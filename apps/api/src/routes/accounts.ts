import { createHash } from "node:crypto";
import { accountLinks, authChallenges, chainAnchors, keyCards, operations } from "@unveil/db";
import { ChainUnavailableError, RecipientError, latestBlock, resolveVerifiedRecipient } from "@unveil/qorechain";
import { canonicalText, qorAddress, recipientCardSchema, signedStatementSchema, uuid } from "@unveil/shared";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { reconcileOperation } from "../finalize.ts";
import type { AppContext } from "../context.ts";
import { ApiError, notFound } from "../errors.ts";
import { parseBody } from "../http.ts";
import { createOperation, findIdempotent, publicOperation } from "../operations.ts";
import { requireSession } from "../session.ts";
import { acceptStatement, expectedMemo, storeStatement } from "../signed.ts";

const requestHash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

export function accountRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post("/accounts/links", async (req, reply) => {
    const s = await requireSession(ctx, req);
    const body = parseBody(z.strictObject({ challengeId: uuid, signed: signedStatementSchema, idempotencyKey: uuid }), req.body);
    const prior = await findIdempotent(ctx, s.userId, "account-link", body.idempotencyKey, requestHash(body));
    if (prior) return publicOperation(prior);
    const [challenge] = await ctx.db
      .select()
      .from(authChallenges)
      .where(and(eq(authChallenges.id, body.challengeId), eq(authChallenges.purpose, "account-link"), isNull(authChallenges.consumedAt), gt(authChallenges.expiresAt, new Date())));
    if (!challenge || challenge.sessionId !== s.sessionId || challenge.payload !== body.signed.payload) {
      throw new ApiError("CHALLENGE_INVALID", "This link request expired, was used, or belongs to another session.");
    }
    const preview = JSON.parse(challenge.payload) as { body: { linkId: string; qorexAddress: string; dedicatedAddress: string } };
    const accepted = await acceptStatement(ctx, body.signed, "account-link", [preview.body.qorexAddress, preview.body.dedicatedAddress]);
    const [taken] = await ctx.db.select().from(accountLinks).where(eq(accountLinks.dedicatedAddress, preview.body.dedicatedAddress));
    if (taken) throw new ApiError("CONFLICT", "This dedicated account is already linked to an identity.");
    const op = await ctx.db.transaction(async (tx) => {
      const consumed = await tx
        .update(authChallenges)
        .set({ consumedAt: new Date() })
        .where(and(eq(authChallenges.id, challenge.id), isNull(authChallenges.consumedAt)))
        .returning();
      if (consumed.length !== 1) throw new ApiError("CHALLENGE_INVALID", "This link request was already used.");
      const statementId = await storeStatement(ctx, tx, accepted);
      await tx.insert(accountLinks).values({
        id: preview.body.linkId,
        userId: s.userId,
        qorexAddress: preview.body.qorexAddress,
        dedicatedAddress: preview.body.dedicatedAddress,
        statementId,
        status: "pending",
      });
      return createOperation(tx, {
        userId: s.userId,
        officeId: null,
        targetId: preview.body.linkId,
        type: "account-link",
        idempotencyKey: body.idempotencyKey,
        requestHash: requestHash(body),
        statementId,
        context: { linkId: preview.body.linkId },
        memo: expectedMemo("account-link", accepted),
        signer: preview.body.dedicatedAddress,
        action: "account-link",
      });
    });
    reply.status(201);
    return publicOperation(op);
  });

  app.get("/accounts/me", async (req) => {
    const s = await requireSession(ctx, req);
    const links = await ctx.db.select().from(accountLinks).where(eq(accountLinks.userId, s.userId)).orderBy(desc(accountLinks.createdAt));
    const cards = [];
    for (const l of links) {
      const rows = await ctx.db.select().from(keyCards).where(eq(keyCards.accountLinkId, l.id)).orderBy(desc(keyCards.createdAt));
      cards.push(...rows.map((k) => ({ ...k, kemRegisteredHeight: k.kemRegisteredHeight.toString(), observedHeight: k.observedHeight.toString() })));
    }
    return {
      qorexAddress: s.qorexAddress,
      links: links.map((l) => ({ id: l.id, qorexAddress: l.qorexAddress, dedicatedAddress: l.dedicatedAddress, status: l.status, createdAt: l.createdAt, retiredAt: l.retiredAt })),
      cards,
    };
  });

  app.post("/accounts/cards", async (req, reply) => {
    const s = await requireSession(ctx, req);
    if (!s.link || s.link.status === "retired") throw new ApiError("FORBIDDEN", "Link your encryption account first.");
    const link = s.link;
    const body = parseBody(z.strictObject({ card: recipientCardSchema }), req.body);
    if (body.card.address !== link.dedicatedAddress) throw new ApiError("RECIPIENT_INVALID", "Card belongs to another account.");
    let verified;
    try {
      verified = await resolveVerifiedRecipient(ctx.chain.rest, link.dedicatedAddress, body.card);
    } catch (err) {
      if (err instanceof RecipientError) throw new ApiError("RECIPIENT_INVALID", err.message);
      if (err instanceof ChainUnavailableError) throw new ApiError("CHAIN_UNAVAILABLE", "Diana is unreachable. Try again.", true);
      throw err;
    }
    const head = await latestBlock(ctx.chain.rest);
    const [existing] = await ctx.db.select().from(keyCards).where(eq(keyCards.cardDigest, verified.cardDigest));
    if (existing) return { id: existing.id, cardDigest: existing.cardDigest, status: existing.status };
    const row = await ctx.db.transaction(async (tx) => {
      await tx
        .update(keyCards)
        .set({ status: "retired", retiredAt: new Date() })
        .where(and(eq(keyCards.accountLinkId, link.id), eq(keyCards.status, "current")));
      const [k] = await tx
        .insert(keyCards)
        .values({
          accountLinkId: link.id,
          address: link.dedicatedAddress,
          card: body.card,
          cardDigest: verified.cardDigest,
          kemFingerprint: verified.mlkemFingerprint,
          kemRegisteredHeight: verified.kemRegisteredHeight,
          observedHeight: head.height,
          status: "current",
        })
        .returning();
      return k as typeof keyCards.$inferSelect;
    });
    reply.status(201);
    return { id: row.id, cardDigest: row.cardDigest, status: row.status };
  });

  app.get<{ Params: { address: string } }>("/accounts/cards/:address", async (req) => {
    if (!qorAddress.safeParse(req.params.address).success) throw notFound();
    const [card] = await ctx.db
      .select()
      .from(keyCards)
      .where(and(eq(keyCards.address, req.params.address), eq(keyCards.status, "current"), eq(keyCards.published, true)));
    if (!card) throw notFound();
    return { card: card.card, cardDigest: card.cardDigest, kemRegisteredHeight: card.kemRegisteredHeight.toString(), observedHeight: card.observedHeight.toString(), canonical: canonicalText(card.card) };
  });

  app.post<{ Params: { id: string } }>("/operations/:id/transaction", async (req) => {
    const s = await requireSession(ctx, req);
    const body = parseBody(z.strictObject({ txHash: z.string().regex(/^[0-9A-F]{64}$/) }), req.body);
    const [op] = await ctx.db.select().from(operations).where(and(eq(operations.id, req.params.id), eq(operations.actorUserId, s.userId)));
    if (!op) throw notFound();
    const c = op.context as { expectedMemo: string; expectedSigner: string; anchorAction: string };
    if (op.anchorId) {
      const [a] = await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, op.anchorId));
      if (a?.txHash !== body.txHash) throw new ApiError("CONFLICT", "A different transaction is already attached to this operation.");
      return publicOperation(op, a);
    }
    if (op.state !== "statement_signed") throw new ApiError("CONFLICT", `Operation is ${op.state}.`);
    try {
      const updated = await ctx.db.transaction(async (tx) => {
        const [anchor] = await tx
          .insert(chainAnchors)
          .values({
            statementId: op.statementId,
            action: c.anchorAction,
            chainId: "qorechain-diana",
            txHash: body.txHash,
            expectedMemo: c.expectedMemo,
            expectedSigner: c.expectedSigner,
            status: "pending",
          })
          .returning();
        const [u] = await tx
          .update(operations)
          .set({ anchorId: (anchor as { id: string }).id, state: "pending", nextCheckAt: new Date(), updatedAt: new Date() })
          .where(eq(operations.id, op.id))
          .returning();
        return { op: u as typeof operations.$inferSelect, anchor: anchor as typeof chainAnchors.$inferSelect };
      });
      return publicOperation(updated.op, updated.anchor);
    } catch (err) {
      if (/unique|duplicate/i.test((err as Error).message)) throw new ApiError("CONFLICT", "This transaction is attached to another intent.");
      throw err;
    }
  });

  app.get<{ Params: { id: string } }>("/operations/:id", async (req) => {
    const s = await requireSession(ctx, req);
    const [op] = await ctx.db.select().from(operations).where(and(eq(operations.id, req.params.id), eq(operations.actorUserId, s.userId)));
    if (!op) throw notFound();
    const [a] = op.anchorId ? await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, op.anchorId)) : [];
    return publicOperation(op, a);
  });

  app.post<{ Params: { id: string } }>("/operations/:id/check", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req) => {
    const s = await requireSession(ctx, req);
    const [op] = await ctx.db.select().from(operations).where(and(eq(operations.id, req.params.id), eq(operations.actorUserId, s.userId)));
    if (!op) throw notFound();
    const updated = await reconcileOperation(ctx, op.id);
    const [a] = updated.anchorId ? await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, updated.anchorId)) : [];
    return publicOperation(updated, a);
  });

  app.post<{ Params: { id: string } }>("/operations/:id/cancel", async (req) => {
    const s = await requireSession(ctx, req);
    const [op] = await ctx.db
      .update(operations)
      .set({ state: "cancelled_before_broadcast", updatedAt: new Date() })
      .where(and(eq(operations.id, req.params.id), eq(operations.actorUserId, s.userId), eq(operations.state, "statement_signed")))
      .returning();
    if (!op) throw new ApiError("CONFLICT", "Only operations that were never broadcast can be cancelled.");
    return publicOperation(op);
  });
}
