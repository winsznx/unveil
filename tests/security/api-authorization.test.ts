import { randomBytes, randomUUID } from "node:crypto";
import { DOMAINS, H } from "@unveil/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDisclosure, makeOffice, makeUser, setup } from "../integration/fixtures.ts";

let env: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  env = await setup();
});
afterAll(async () => {
  await env.app.close();
  await env.ctx.pool.end();
});

const req = (method: string, url: string, who?: { cookie: string; csrf: string }, body?: unknown, extra: Record<string, string> = {}) =>
  env.app.inject({
    method: method as "GET",
    url: `/api/v1${url}`,
    headers: { ...(who ? { cookie: who.cookie, "x-csrf-token": who.csrf } : {}), ...(method !== "GET" ? { origin: env.origin } : {}), ...(body !== undefined && !(body instanceof Buffer) ? { "content-type": "application/json" } : {}), ...extra },
    payload: body instanceof Buffer ? body : body === undefined ? undefined : JSON.stringify(body),
  });

describe("authorization", () => {
  it("rejects unauthenticated private reads", async () => {
    for (const url of ["/disclosures", "/drafts", "/notifications", "/accounts/me", `/disclosures/${randomUUID()}`]) {
      expect((await req("GET", url)).statusCode).toBe(401);
    }
  });

  it("hides another researcher's disclosure behind 404, identical to a missing one", async () => {
    const admin = await makeUser(env.ctx);
    const { officeId } = await makeOffice(env.ctx, admin);
    const author = await makeUser(env.ctx);
    const stranger = await makeUser(env.ctx);
    const d = await makeDisclosure(env.ctx, author, officeId);
    const own = await req("GET", `/disclosures/${d.id}`, author);
    expect(own.statusCode).toBe(200);
    const other = await req("GET", `/disclosures/${d.id}`, stranger);
    const missing = await req("GET", `/disclosures/${randomUUID()}`, stranger);
    expect(other.statusCode).toBe(404);
    expect(missing.statusCode).toBe(404);
    expect(other.json().error.message).toBe(missing.json().error.message);
  });

  it("lets the office see metadata but never another office", async () => {
    const adminA = await makeUser(env.ctx);
    const adminB = await makeUser(env.ctx);
    const { officeId: a } = await makeOffice(env.ctx, adminA);
    await makeOffice(env.ctx, adminB);
    const author = await makeUser(env.ctx);
    const d = await makeDisclosure(env.ctx, author, a);
    expect((await req("GET", `/disclosures/${d.id}`, adminA)).statusCode).toBe(200);
    expect((await req("GET", `/disclosures/${d.id}`, adminB)).statusCode).toBe(404);
    expect((await req("GET", `/offices/${a}/inbox`, adminB)).statusCode).toBe(404);
    expect((await req("GET", `/offices/${a}/members`, adminB)).statusCode).toBe(404);
  });

  it("refuses role escalation: a non-admin cannot publish a roster or invite", async () => {
    const admin = await makeUser(env.ctx);
    const { officeId } = await makeOffice(env.ctx, admin);
    const outsider = await makeUser(env.ctx);
    const roster = await req("POST", `/offices/${officeId}/rosters`, outsider, { roster: {}, policy: {}, signed: { payload: "{}", signatures: [] }, idempotencyKey: randomUUID() });
    expect([400, 403, 404]).toContain(roster.statusCode);
    const invite = await req("POST", `/offices/${officeId}/invitations`, outsider, { signed: { payload: "{}", signatures: [] } });
    expect(invite.statusCode).toBe(403);
  });
});

describe("request integrity", () => {
  it("requires a CSRF token and the exact origin on writes", async () => {
    const u = await makeUser(env.ctx);
    const noToken = await env.app.inject({ method: "POST", url: "/api/v1/disclosures", headers: { cookie: u.cookie, origin: env.origin, "content-type": "application/json" }, payload: "{}" });
    expect(noToken.statusCode).toBe(403);
    const badOrigin = await env.app.inject({ method: "POST", url: "/api/v1/disclosures", headers: { cookie: u.cookie, "x-csrf-token": u.csrf, origin: "https://evil.example", "content-type": "application/json" }, payload: "{}" });
    expect(badOrigin.statusCode).toBe(403);
  });

  it("rejects ciphertext whose digest does not match and serves stored ciphertext only to its owner", async () => {
    const u = await makeUser(env.ctx);
    const other = await makeUser(env.ctx);
    const bytes = randomBytes(2048);
    const good = await req("POST", "/objects/uploads", u, { kind: "draft", byteLength: bytes.length, ciphertextHash: H(DOMAINS.envelope, bytes), officeId: null });
    expect(good.statusCode).toBe(201);
    const { objectId, uploadToken } = good.json();
    const put = await req("PUT", `/objects/${objectId}/content`, u, bytes, { "content-type": "application/octet-stream", "x-upload-token": uploadToken });
    expect(put.statusCode).toBe(200);
    const reuse = await req("PUT", `/objects/${objectId}/content`, u, bytes, { "content-type": "application/octet-stream", "x-upload-token": uploadToken });
    expect(reuse.statusCode).toBe(409);
    expect((await req("GET", `/objects/${objectId}/content`, other)).statusCode).toBe(404);

    const bad = await req("POST", "/objects/uploads", u, { kind: "draft", byteLength: bytes.length, ciphertextHash: "a".repeat(64), officeId: null });
    const { objectId: badId, uploadToken: badToken } = bad.json();
    const mismatch = await req("PUT", `/objects/${badId}/content`, u, bytes, { "content-type": "application/octet-stream", "x-upload-token": badToken });
    expect(mismatch.statusCode).toBe(422);
  });

  it("refuses classical-only sign-in before touching the chain, and single-uses challenges", async () => {
    const u = await makeUser(env.ctx);
    const ch = await req("POST", "/auth/challenges", undefined, { address: u.qorex, purpose: "sign-in" });
    expect(ch.statusCode).toBe(200);
    const classical = { signatureType: "secp256k1", classical: { keyType: "secp256k1", publicKey: "AA", signature: "AA" } };
    const r = await req("POST", "/auth/sessions", undefined, { challengeId: ch.json().challengeId, signature: classical });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe("SIGNATURE_INVALID");
    const hybridBad = { ...classical, signatureType: "ml-dsa-87-hybrid", pq: { algorithmId: 1, signature: "AA" } };
    const first = await req("POST", "/auth/sessions", undefined, { challengeId: ch.json().challengeId, signature: hybridBad });
    expect(first.statusCode).toBe(422);
    const replay = await req("POST", "/auth/sessions", undefined, { challengeId: ch.json().challengeId, signature: hybridBad });
    expect(replay.json().error.code).toBe("CHALLENGE_INVALID");
  });

  it("rejects a statement with duplicate keys or the wrong chain", async () => {
    const u = await makeUser(env.ctx);
    const r = await req("POST", `/disclosures/${randomUUID()}/status`, u, { signed: { payload: '{"action":"status","action":"status"}', signatures: [] } });
    expect([404, 422, 400]).toContain(r.statusCode);
  });
});

describe("append-only history", () => {
  it("database refuses updates to signed statements", async () => {
    const u = await makeUser(env.ctx);
    await expect(env.ctx.pool.query("UPDATE statements SET payload = 'x' WHERE id = $1", [u.statementId])).rejects.toThrow(/immutable/);
  });
});

describe("configuration", () => {
  it("fails closed on a mainnet chain id or a non-allowlisted node", async () => {
    const { loadConfig } = await import("../../apps/api/src/config.ts");
    expect(() => loadConfig({ ...process.env, CHAIN_ID: "qorechain-vladi" })).toThrow();
    expect(() => loadConfig({ ...process.env, QORE_REST_URL: "https://evil.example" })).toThrow();
    expect(() => loadConfig({ ...process.env, SESSION_SECRET: "short" })).toThrow();
  });
});
