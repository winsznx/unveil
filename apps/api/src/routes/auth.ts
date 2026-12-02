import { createHash, randomBytes, randomUUID } from "node:crypto";
import { verifyMessageWithChain } from "@qorechain/qoresign/network";
import type { MessageSignature } from "@qorechain/qoresign";
import { authChallenges, sessions, users } from "@unveil/db";
import { CHAIN_ID, canonicalText, messageSignatureSchema, qorAddress, toB64u, uuid } from "@unveil/shared";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.ts";
import { ApiError } from "../errors.ts";
import { parseBody } from "../http.ts";
import { cookieName, createSession, readSession, requireSession } from "../session.ts";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export function authRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post("/auth/challenges", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const body = parseBody(
      z.strictObject({
        address: qorAddress,
        purpose: z.enum(["sign-in", "account-link"]),
        dedicatedAddress: qorAddress.optional(),
      }),
      req.body,
    );
    let sessionId: string | null = null;
    let statement: Record<string, unknown>;
    const id = randomUUID();
    const issuedAt = new Date();
    const header = {
      schema: "unveil-statement/1",
      chainId: CHAIN_ID,
      origin: ctx.config.APP_ORIGIN,
      id,
      actorAddress: body.address,
      issuedAt: issuedAt.toISOString(),
      expiresAt: new Date(issuedAt.getTime() + CHALLENGE_TTL_MS).toISOString(),
      nonce: toB64u(randomBytes(32)),
    };
    if (body.purpose === "sign-in") {
      statement = { ...header, accountLinkId: null, action: "sign-in", body: { challengeId: id, purpose: "session" } };
    } else {
      const s = await requireSession(ctx, req);
      if (s.qorexAddress !== body.address) throw new ApiError("FORBIDDEN", "Link challenges are issued for your signed-in QoreX account only.");
      if (!body.dedicatedAddress || body.dedicatedAddress === body.address) {
        throw new ApiError("BAD_REQUEST", "A dedicated account distinct from your QoreX account is required.");
      }
      sessionId = s.sessionId;
      const linkId = randomUUID();
      statement = {
        ...header,
        accountLinkId: linkId,
        action: "account-link",
        body: { linkId, qorexAddress: body.address, dedicatedAddress: body.dedicatedAddress, challengeId: id },
      };
    }
    const payload = canonicalText(statement);
    await ctx.db.insert(authChallenges).values({
      id,
      nonceHash: createHash("sha256").update(header.nonce).digest("hex"),
      expectedAddress: body.address,
      purpose: body.purpose,
      origin: ctx.config.APP_ORIGIN,
      sessionId,
      payload,
      expiresAt: new Date(header.expiresAt),
    });
    return { challengeId: id, payload, expiresAt: header.expiresAt };
  });

  app.post("/auth/sessions", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const body = parseBody(z.strictObject({ challengeId: uuid, signature: messageSignatureSchema }), req.body);
    if (body.signature.signatureType !== "ml-dsa-87-hybrid" || !body.signature.pq) {
      throw new ApiError("SIGNATURE_INVALID", "A hybrid ML-DSA-87 signature is required. Classical-only signatures are refused.");
    }
    const [challenge] = await ctx.db
      .update(authChallenges)
      .set({ consumedAt: new Date() })
      .where(
        and(
          eq(authChallenges.id, body.challengeId),
          eq(authChallenges.purpose, "sign-in"),
          isNull(authChallenges.consumedAt),
          gt(authChallenges.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!challenge) throw new ApiError("CHALLENGE_INVALID", "This sign-in request expired or was already used. Start again.");
    try {
      await verifyMessageWithChain({
        rest: ctx.chain.rest,
        chainId: CHAIN_ID,
        signer: challenge.expectedAddress,
        data: challenge.payload,
        signature: body.signature as MessageSignature,
        requirePq: true,
      });
    } catch {
      throw new ApiError("SIGNATURE_INVALID", "Signature did not verify against this account's registered keys on Diana.");
    }
    const [existing] = await ctx.db.select().from(users).where(eq(users.qorexAddress, challenge.expectedAddress));
    const user = existing ?? (await ctx.db.insert(users).values({ qorexAddress: challenge.expectedAddress }).returning())[0];
    if (!user || user.disabledAt) throw new ApiError("FORBIDDEN", "This account is disabled.");
    const session = await createSession(ctx, reply, user.id, challenge.expectedAddress);
    reply.status(201);
    return { ...session, qorexAddress: challenge.expectedAddress };
  });

  app.get("/auth/session", async (req) => {
    const s = await readSession(ctx, req);
    if (!s) throw new ApiError("UNAUTHENTICATED", "Not signed in.");
    return { userId: s.userId, qorexAddress: s.qorexAddress, link: s.link ?? null, expiresAt: s.expiresAt.toISOString() };
  });

  /** A fresh CSRF token for a tab that lost it (reload). Session cookie is still required. */
  app.post("/auth/session/csrf", async (req) => {
    const s = await readSession(ctx, req);
    if (!s) throw new ApiError("UNAUTHENTICATED", "Not signed in.");
    if (req.headers.origin !== ctx.config.APP_ORIGIN) throw new ApiError("FORBIDDEN", "Request origin not allowed.");
    const csrf = randomBytes(32).toString("base64url");
    const { keyedHash } = await import("../session.ts");
    await ctx.db.update(sessions).set({ csrfHash: keyedHash(ctx, csrf) }).where(eq(sessions.id, s.sessionId));
    return { csrfToken: csrf };
  });

  app.delete("/auth/session", async (req, reply) => {
    const s = await requireSession(ctx, req);
    await ctx.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, s.sessionId));
    reply.clearCookie(cookieName(ctx), { path: "/" });
    reply.status(204);
  });
}
