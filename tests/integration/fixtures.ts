import { randomBytes, randomUUID } from "node:crypto";
import { loadConfig } from "../../apps/api/src/config.ts";
import { createContext, type AppContext } from "../../apps/api/src/context.ts";
import { buildServer } from "../../apps/api/src/server.ts";
import { keyedHash } from "../../apps/api/src/session.ts";
import { accountLinks, disclosures, keyCards, officePolicies, offices, rosters, sessions, statements, chainAnchors, memberships, users } from "../../packages/db/src/index.ts";

process.loadEnvFile?.(new URL("../../.env", import.meta.url).pathname);

export async function setup() {
  const config = loadConfig({ ...process.env, NODE_ENV: "test", LOG_LEVEL: "fatal" });
  const ctx = createContext(config);
  const app = await buildServer(ctx);
  await app.ready();
  return { ctx, app, origin: config.APP_ORIGIN };
}


/**
 * Test identities are inserted directly so authorization can be exercised
 * without chain-backed sign-in. Sign-in itself is covered by the live suite.
 */
export async function makeUser(ctx: AppContext) {
  const { bech32 } = await import("@scure/base");
  const addr = () => bech32.encode("qor", bech32.toWords(randomBytes(20)));
  const qorex = addr();
  const dedicated = addr();
  const [user] = await ctx.db.insert(users).values({ qorexAddress: qorex }).returning();
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(32).toString("base64url");
  await ctx.db.insert(sessions).values({ userId: user!.id, qorexAddress: qorex, tokenHash: keyedHash(ctx, token), csrfHash: keyedHash(ctx, csrf), expiresAt: new Date(Date.now() + 3600_000) });
  const [st] = await ctx.db
    .insert(statements)
    .values({ action: "account-link", chainId: "qorechain-diana", actorAddress: qorex, payload: `{"fixture":"${randomUUID()}"}`, payloadDigest: randomBytes(32).toString("hex"), signatures: [], signedEventDigest: randomBytes(32).toString("hex"), nonce: randomUUID(), issuedAt: new Date() })
    .returning();
  const linkId = randomUUID();
  await ctx.db.insert(accountLinks).values({ id: linkId, userId: user!.id, qorexAddress: qorex, dedicatedAddress: dedicated, statementId: st!.id, status: "active" });
  const cookieName = ctx.config.secure ? "__Host-unveil_session" : "unveil_session";
  return { user: user!, linkId, qorex, dedicated, cookie: `${cookieName}=${token}`, csrf, statementId: st!.id };
}

export async function makeOffice(ctx: AppContext, admin: Awaited<ReturnType<typeof makeUser>>) {
  const officeId = randomUUID();
  const [anchor] = await ctx.db
    .insert(chainAnchors)
    .values({ statementId: admin.statementId, action: "roster", chainId: "qorechain-diana", txHash: randomBytes(32).toString("hex").toUpperCase(), expectedMemo: "fixture", expectedSigner: admin.dedicated, status: "confirmed", height: 1n })
    .returning();
  await ctx.db.insert(offices).values({ id: officeId, slug: `fx-${officeId.slice(0, 8)}`, publicName: "Fixture Office", publicContactUrl: "https://example.org", trustKind: "demo", rootLinkId: admin.linkId, rootStatementId: admin.statementId, rootAnchorId: anchor!.id, active: true });
  const policy = { schema: "unveil-policy/1", officeId, sequence: 1, previousPolicyDigest: null, instructions: "", questions: [], intakeRoles: ["admin", "intake"], recoveryLinkIds: [], retentionDays: 90, acceptingDisclosures: true, exportDisclaimer: "" };
  const [p] = await ctx.db.insert(officePolicies).values({ officeId, sequence: 1, policy, policyDigest: randomBytes(32).toString("hex") }).returning();
  const roster = { schema: "unveil-roster/1", chainId: "qorechain-diana", officeId, sequence: 1, previousRosterDigest: null, policyDigest: p!.policyDigest, members: [{ linkId: admin.linkId, address: admin.dedicated, qorexAddress: admin.qorex, roles: ["admin", "intake", "reviewer"], cardDigest: "0".repeat(64), displayName: "" }] };
  const [r] = await ctx.db.insert(rosters).values({ officeId, sequence: 1, policyId: p!.id, roster, rosterDigest: randomBytes(32).toString("hex"), statementId: admin.statementId, anchorId: anchor!.id, status: "active" }).returning();
  await ctx.db.update(offices).set({ currentRosterId: r!.id }).where((await import("drizzle-orm")).eq(offices.id, officeId));
  for (const role of ["admin", "intake", "reviewer"] as const) await ctx.db.insert(memberships).values({ officeId, accountLinkId: admin.linkId, role, status: "active", joinedRosterId: r!.id });
  return { officeId };
}

export async function makeDisclosure(ctx: AppContext, author: Awaited<ReturnType<typeof makeUser>>, officeId: string) {
  const [d] = await ctx.db.insert(disclosures).values({ id: randomUUID(), officeId, authorUserId: author.user.id, authorLinkId: author.linkId, opaqueReference: `UNV-${randomBytes(5).toString("hex").toUpperCase()}`, workflowState: "draft" }).returning();
  return d!;
}


