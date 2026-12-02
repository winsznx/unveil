import { createHash, randomBytes } from "node:crypto";
import {
  accessGrants,
  accountLinks,
  acknowledgements,
  assignments,
  chainAnchors,
  disclosures,
  drafts,
  events,
  feedback,
  keyCards,
  objects,
  offices,
  operations,
  recipientSnapshots,
  reservations,
  statements,
  versions,
} from "@unveil/db";
import { DOMAINS, H, Hjson, LIMITS, hex32, signedStatementSchema, uuid } from "@unveil/shared";
import { and, asc, desc, eq, gt, inArray, lt, or } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { disclosureAccess, versionKeyAccess } from "../access.ts";
import type { AppContext } from "../context.ts";
import { ApiError, forbidden, notFound } from "../errors.ts";
import { decodeCursor, page, parseBody } from "../http.ts";
import { createOperation, findIdempotent, publicOperation } from "../operations.ts";
import { activeRoles, readSession, requireActiveLink, requireSession, type SessionInfo } from "../session.ts";
import { acceptStatement, expectedMemo, storeStatement } from "../signed.ts";
import { getCiphertext, putCiphertext } from "../storage.ts";
import { currentRoster } from "./offices.ts";

const requestHash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const RESERVATION_TTL_MS = 15 * 60 * 1000;
const opaqueRef = () => `UNV-${randomBytes(5).toString("hex").toUpperCase()}`;

async function anchorOf(ctx: AppContext, id: string | null) {
  if (!id) return null;
  const [a] = await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, id));
  return a ? { txHash: a.txHash, height: a.height?.toString() ?? null, blockTime: a.blockTime, status: a.status, corroborated: a.corroborated } : null;
}

async function linkAddress(ctx: AppContext, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await ctx.db.select({ id: accountLinks.id, address: accountLinks.dedicatedAddress }).from(accountLinks).where(inArray(accountLinks.id, ids));
  return new Map(rows.map((r) => [r.id, r.address]));
}

export async function disclosureDetail(ctx: AppContext, s: SessionInfo, disclosureId: string) {
  const access = await disclosureAccess(ctx, s, disclosureId);
  const d = access.disclosure;
  const myLinkId = s.link?.status === "active" ? s.link.id : null;
  const [office] = await ctx.db.select().from(offices).where(eq(offices.id, d.officeId));
  const vs = await ctx.db.select().from(versions).where(eq(versions.disclosureId, d.id)).orderBy(asc(versions.versionNo));
  const out = [];
  for (const v of vs) {
    const snaps = await ctx.db.select().from(recipientSnapshots).where(eq(recipientSnapshots.versionId, v.id));
    const acks = await ctx.db.select().from(acknowledgements).where(eq(acknowledgements.versionId, v.id)).orderBy(asc(acknowledgements.createdAt));
    const grants = await ctx.db.select().from(accessGrants).where(eq(accessGrants.versionId, v.id));
    const fb = await ctx.db.select().from(feedback).where(eq(feedback.versionId, v.id)).orderBy(asc(feedback.createdAt));
    const [sub] = await ctx.db.select().from(statements).where(eq(statements.id, v.submissionStatementId));
    const addr = await linkAddress(ctx, [
      ...snaps.map((x) => x.recipientLinkId),
      ...acks.map((a) => a.reviewerLinkId),
      ...grants.flatMap((g) => [g.recipientLinkId, g.sourceLinkId]),
      ...fb.map((f) => f.authorLinkId),
    ]);
    const keyAccess = myLinkId ? await versionKeyAccess(ctx, v.id, myLinkId) : { originalRecipient: false, grants: [] };
    const ackOut = [];
    for (const a of acks) ackOut.push({ id: a.id, reviewerAddress: addr.get(a.reviewerLinkId), state: a.state, grantId: a.grantId, createdAt: a.createdAt, anchor: await anchorOf(ctx, a.anchorId) });
    const grantOut = [];
    for (const g of grants) grantOut.push({ id: g.id, sourceAddress: addr.get(g.sourceLinkId), recipientAddress: addr.get(g.recipientLinkId), recipientLinkId: g.recipientLinkId, state: g.state, envelopeHash: g.envelopeHash, objectId: g.objectId, issuedAt: g.issuedAt, revokedAt: g.revokedAt, anchor: await anchorOf(ctx, g.anchorId) });
    out.push({
      id: v.id,
      versionNo: v.versionNo,
      versionDigest: v.versionDigest,
      parentDigest: v.parentDigest,
      envelopeHash: v.envelopeHash,
      recipientSetDigest: v.recipientSetDigest,
      submittedAt: v.submittedAt,
      isLatest: d.latestVersionId === v.id,
      submission: { payloadDigest: sub?.payloadDigest, payload: sub?.payload, anchor: await anchorOf(ctx, v.anchorId) },
      recipients: snaps.map((x) => ({ linkId: x.recipientLinkId, address: addr.get(x.recipientLinkId), role: x.roleAtSeal })),
      myAccess: {
        originalObjectId: keyAccess.originalRecipient ? v.objectId : null,
        grants: keyAccess.grants.map((g) => ({ grantId: g.id, objectId: g.objectId, envelopeHash: g.envelopeHash })),
      },
      acknowledgements: ackOut,
      grants: grantOut,
      feedback: fb.map((f) => ({
        id: f.id,
        type: f.type,
        authorAddress: addr.get(f.authorLinkId),
        createdAt: f.createdAt,
        objectId: myLinkId && ((f.recipientLinkIds as string[]).includes(myLinkId) || f.authorLinkId === myLinkId) ? f.objectId : null,
      })),
    });
  }
  const evs = await ctx.db.select().from(events).where(eq(events.disclosureId, d.id)).orderBy(asc(events.eventSeq));
  const as = await ctx.db.select().from(assignments).where(eq(assignments.disclosureId, d.id));
  const addr = await linkAddress(ctx, [...evs.flatMap((e) => (e.actorLinkId ? [e.actorLinkId] : [])), ...as.map((a) => a.reviewerLinkId), d.authorLinkId]);
  return {
    id: d.id,
    officeId: d.officeId,
    officeName: office?.publicName,
    trustKind: office?.trustKind,
    opaqueReference: d.opaqueReference,
    workflowState: d.workflowState,
    eventSeq: d.eventSeq,
    authorAddress: addr.get(d.authorLinkId),
    authorLinkId: d.authorLinkId,
    isAuthor: access.isAuthor,
    myRoles: [...access.roles],
    assigned: access.assigned,
    latestVersionId: d.latestVersionId,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    versions: out,
    assignments: as.map((a) => ({ id: a.id, reviewerLinkId: a.reviewerLinkId, reviewerAddress: addr.get(a.reviewerLinkId), state: a.state, assignedAt: a.assignedAt })),
    events: evs.map((e) => ({ seq: e.eventSeq, type: e.eventType, actorAddress: e.actorLinkId ? addr.get(e.actorLinkId) : null, versionId: e.versionId, reasonCode: e.reasonCode, createdAt: e.createdAt })),
  };
}

function summary(d: typeof disclosures.$inferSelect, latest: typeof versions.$inferSelect | undefined, officeName: string | undefined) {
  return {
    id: d.id,
    officeId: d.officeId,
    officeName,
    opaqueReference: d.opaqueReference,
    workflowState: d.workflowState,
    latestVersionNo: latest?.versionNo ?? null,
    latestVersionDigest: latest?.versionDigest ?? null,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

export function disclosureRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post("/disclosures", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const body = parseBody(z.strictObject({ officeId: uuid }), req.body);
    const cur = await currentRoster(ctx, body.officeId);
    if (!cur || !cur.office.active || !cur.policyJson.acceptingDisclosures) throw new ApiError("CONFLICT", "This office is not accepting disclosures.");
    const [card] = await ctx.db.select().from(keyCards).where(and(eq(keyCards.accountLinkId, s.link.id), eq(keyCards.status, "current")));
    if (!card) throw new ApiError("RECIPIENT_INVALID", "Your encryption account has no current recipient card.");
    const [d] = await ctx.db
      .insert(disclosures)
      .values({ id: crypto.randomUUID(), officeId: body.officeId, authorUserId: s.userId, authorLinkId: s.link.id, opaqueReference: opaqueRef(), workflowState: "draft" })
      .returning();
    reply.status(201);
    return summary(d as typeof disclosures.$inferSelect, undefined, cur.office.publicName);
  });

  app.get<{ Querystring: { limit?: string; cursor?: string; state?: string } }>("/disclosures", async (req) => {
    const s = await requireSession(ctx, req);
    const limit = Math.min(Number(req.query.limit ?? 25) || 25, 100);
    const cursor = decodeCursor(req.query.cursor);
    const rows = await ctx.db
      .select({ d: disclosures, officeName: offices.publicName })
      .from(disclosures)
      .innerJoin(offices, eq(offices.id, disclosures.officeId))
      .where(
        and(
          eq(disclosures.authorUserId, s.userId),
          cursor ? or(lt(disclosures.createdAt, cursor.createdAt), and(eq(disclosures.createdAt, cursor.createdAt), lt(disclosures.id, cursor.id))) : undefined,
        ),
      )
      .orderBy(desc(disclosures.createdAt), desc(disclosures.id))
      .limit(limit + 1);
    const ids = rows.map((r) => r.d.latestVersionId).filter((x): x is string => !!x);
    const latest = ids.length ? await ctx.db.select().from(versions).where(inArray(versions.id, ids)) : [];
    const p = page(rows.map((r) => ({ ...r, id: r.d.id, createdAt: r.d.createdAt })), limit);
    return { items: p.items.map((r) => summary(r.d, latest.find((v) => v.id === r.d.latestVersionId), r.officeName)), nextCursor: p.nextCursor };
  });

  app.get<{ Params: { id: string }; Querystring: { limit?: string; cursor?: string } }>("/offices/:id/inbox", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const roles = await activeRoles(ctx, req.params.id, s.link.id);
    if (roles.size === 0) throw notFound();
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 100);
    const onlyAssigned = !roles.has("admin") && !roles.has("intake");
    const assignedIds = onlyAssigned
      ? (await ctx.db.select({ id: assignments.disclosureId }).from(assignments).where(and(eq(assignments.reviewerLinkId, s.link.id), eq(assignments.state, "active")))).map((r) => r.id)
      : null;
    if (assignedIds && assignedIds.length === 0) return { items: [], nextCursor: null, myRoles: [...roles] };
    const rows = await ctx.db
      .select()
      .from(disclosures)
      .where(and(eq(disclosures.officeId, req.params.id), assignedIds ? inArray(disclosures.id, assignedIds) : undefined))
      .orderBy(desc(disclosures.updatedAt))
      .limit(limit);
    const visible = rows.filter((d) => d.latestVersionId);
    const latest = visible.length ? await ctx.db.select().from(versions).where(inArray(versions.id, visible.map((d) => d.latestVersionId as string))) : [];
    const as = visible.length
      ? await ctx.db.select().from(assignments).where(and(inArray(assignments.disclosureId, visible.map((d) => d.id)), eq(assignments.state, "active")))
      : [];
    const addr = await linkAddress(ctx, as.map((a) => a.reviewerLinkId));
    return {
      myRoles: [...roles],
      items: visible.map((d) => {
        const v = latest.find((x) => x.id === d.latestVersionId);
        return {
          ...summary(d, v, undefined),
          submittedAt: v?.submittedAt ?? null,
          assignees: as.filter((a) => a.disclosureId === d.id).map((a) => addr.get(a.reviewerLinkId)),
        };
      }),
      nextCursor: null,
    };
  });

  app.get<{ Params: { id: string } }>("/disclosures/:id", async (req) => {
    if (!uuid.safeParse(req.params.id).success) throw notFound();
    const s = await requireSession(ctx, req);
    return disclosureDetail(ctx, s, req.params.id);
  });

  app.post<{ Params: { id: string } }>("/disclosures/:id/reservations", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const body = parseBody(
      z.strictObject({ expectedLatestDigest: hex32.nullable(), rosterDigest: hex32, policyDigest: hex32, recipientLinkIds: z.array(uuid).min(2).max(LIMITS.maxRecipients) }),
      req.body,
    );
    const access = await disclosureAccess(ctx, s, req.params.id);
    if (!access.isAuthor) throw forbidden("Only the researcher who created this disclosure can submit versions.");
    const d = access.disclosure;
    if (d.workflowState === "closed" || d.workflowState === "withdrawn") throw new ApiError("CONFLICT", "This disclosure is closed.");
    const cur = await currentRoster(ctx, d.officeId);
    if (!cur || !cur.office.active) throw new ApiError("CONFLICT", "This office is not accepting disclosures.");
    if (cur.roster.rosterDigest !== body.rosterDigest || cur.policy.policyDigest !== body.policyDigest) {
      throw new ApiError("STALE", "The office changed a recipient key. Refresh the recipient list before submitting.");
    }
    const [latest] = d.latestVersionId ? await ctx.db.select().from(versions).where(eq(versions.id, d.latestVersionId)) : [];
    if ((latest?.versionDigest ?? null) !== body.expectedLatestDigest) throw new ApiError("STALE", "A newer version was submitted. Review it before continuing.");
    const intake = new Set<string>(cur.policyJson.intakeRoles);
    const allowed = new Set([s.link.id, ...cur.rosterJson.members.filter((m) => m.roles.some((r) => intake.has(r)) || cur.policyJson.recoveryLinkIds.includes(m.linkId)).map((m) => m.linkId)]);
    const chosen = new Set(body.recipientLinkIds);
    if (!chosen.has(s.link.id)) throw new ApiError("VALIDATION", "You must be a recipient of your own disclosure.");
    if (![...chosen].some((id) => id !== s.link.id && cur.rosterJson.members.find((m) => m.linkId === id)?.roles.some((r) => intake.has(r)))) {
      throw new ApiError("VALIDATION", "Include at least one authorized intake recipient.");
    }
    for (const id of cur.policyJson.recoveryLinkIds) if (!chosen.has(id)) throw new ApiError("VALIDATION", "Office policy requires its disclosed recovery recipient.");
    for (const id of chosen) if (!allowed.has(id)) throw new ApiError("VALIDATION", "A selected recipient is not authorized by the office roster.");
    const cards = await ctx.db.select().from(keyCards).where(and(inArray(keyCards.accountLinkId, [...chosen]), eq(keyCards.status, "current")));
    if (cards.length !== chosen.size) throw new ApiError("RECIPIENT_INVALID", "This recipient has not registered an encryption key. Ask the office to complete setup.");
    for (const m of cur.rosterJson.members) {
      const c = cards.find((k) => k.accountLinkId === m.linkId);
      if (c && c.cardDigest !== m.cardDigest) throw new ApiError("STALE", "The office changed a recipient key. Refresh the recipient list before submitting.");
    }
    const resv = await ctx.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(reservations).where(and(eq(reservations.disclosureId, d.id), eq(reservations.state, "active"))).for("update");
      if (existing) {
        const [pendingOp] = await tx
          .select()
          .from(operations)
          .where(and(eq(operations.reservationId, existing.id), inArray(operations.state, ["pending", "broadcast_unknown", "confirmed"])));
        if (pendingOp) throw new ApiError("CONFLICT", "A submission for this disclosure is waiting for chain confirmation.");
        await tx.update(reservations).set({ state: existing.expiresAt < new Date() ? "expired" : "cancelled" }).where(eq(reservations.id, existing.id));
      }
      const [r] = await tx
        .insert(reservations)
        .values({
          disclosureId: d.id,
          officeId: d.officeId,
          actorLinkId: s.link.id,
          targetVersion: (latest?.versionNo ?? 0) + 1,
          parentDigest: latest?.versionDigest ?? null,
          rosterId: cur.roster.id,
          policyId: cur.policy.id,
          recipientCardIds: cards.map((c) => c.id),
          expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
          state: "active",
        })
        .returning();
      return r as typeof reservations.$inferSelect;
    });
    reply.status(201);
    return {
      reservationId: resv.id,
      officeId: d.officeId,
      disclosureId: d.id,
      version: resv.targetVersion,
      parentVersionDigest: resv.parentDigest,
      expiresAt: resv.expiresAt,
      rosterDigest: cur.roster.rosterDigest,
      policyDigest: cur.policy.policyDigest,
      authorLinkId: s.link.id,
      recipients: cards.map((c) => ({ linkId: c.accountLinkId, address: c.address, card: c.card, cardDigest: c.cardDigest })),
    };
  });

  app.delete<{ Params: { id: string } }>("/reservations/:id", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const [r] = await ctx.db.select().from(reservations).where(eq(reservations.id, req.params.id));
    if (!r || r.actorLinkId !== s.link.id) throw notFound();
    const [op] = await ctx.db.select().from(operations).where(and(eq(operations.reservationId, r.id), inArray(operations.state, ["pending", "broadcast_unknown", "confirmed", "finalized"])));
    if (op) throw new ApiError("CONFLICT", "This reservation was already broadcast and can't be cancelled.");
    await ctx.db.update(reservations).set({ state: "cancelled" }).where(and(eq(reservations.id, r.id), eq(reservations.state, "active")));
    reply.status(204);
  });

  app.post<{ Params: { id: string } }>("/disclosures/:id/submissions", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const body = parseBody(z.strictObject({ reservationId: uuid, objectId: uuid, signed: signedStatementSchema, idempotencyKey: uuid }), req.body);
    const prior = await findIdempotent(ctx, s.userId, "submission", body.idempotencyKey, requestHash(body));
    if (prior) return publicOperation(prior);
    const access = await disclosureAccess(ctx, s, req.params.id);
    if (!access.isAuthor) throw forbidden();
    const [r] = await ctx.db.select().from(reservations).where(eq(reservations.id, body.reservationId));
    if (!r || r.disclosureId !== req.params.id || r.state !== "active") throw new ApiError("STALE", "This reservation is no longer active. Start the submission again.");
    if (r.expiresAt < new Date()) throw new ApiError("STALE", "This reservation expired before signing. Start the submission again.");
    const [obj] = await ctx.db.select().from(objects).where(eq(objects.id, body.objectId));
    if (!obj || obj.ownerUserId !== s.userId || obj.kind !== "disclosure" || obj.state !== "uploaded") throw new ApiError("VALIDATION", "Upload the encrypted envelope before signing.");
    const accepted = await acceptStatement(ctx, body.signed, "submission", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const cards = await ctx.db.select().from(keyCards).where(inArray(keyCards.id, r.recipientCardIds as string[]));
    const recipientSet = Hjson(
      DOMAINS.recipients,
      [...cards].sort((x, y) => (x.address < y.address ? -1 : 1)).map((c) => ({ address: c.address, cardDigest: c.cardDigest })),
    );
    const cur = await currentRoster(ctx, r.officeId);
    if (
      accepted.statement.accountLinkId !== s.link.id ||
      b.officeId !== r.officeId ||
      b.disclosureId !== r.disclosureId ||
      b.version !== r.targetVersion ||
      b.parentVersionDigest !== r.parentDigest ||
      b.reservationId !== r.id ||
      b.envelopeHash !== obj.ciphertextHash ||
      b.recipientSetDigest !== recipientSet ||
      b.rosterDigest !== cur?.roster.rosterDigest ||
      b.policyDigest !== cur?.policy.policyDigest ||
      cur?.roster.id !== r.rosterId
    ) {
      throw new ApiError("VALIDATION", "Submission statement does not match the reservation, recipients or uploaded envelope.");
    }
    const op = await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      return createOperation(tx, {
        userId: s.userId,
        officeId: r.officeId,
        targetId: r.disclosureId,
        type: "submission",
        idempotencyKey: body.idempotencyKey,
        requestHash: requestHash(body),
        statementId,
        reservationId: r.id,
        objectId: obj.id,
        context: {
          disclosureId: r.disclosureId,
          officeId: r.officeId,
          reservationId: r.id,
          objectId: obj.id,
          version: b.version,
          versionDigest: b.versionDigest,
          parentDigest: b.parentVersionDigest,
          envelopeHash: b.envelopeHash,
          recipientSetDigest: b.recipientSetDigest,
          authorLinkId: s.link.id,
        },
        memo: expectedMemo("submission", accepted),
        signer: s.link.dedicatedAddress,
        action: "submission",
      });
    });
    reply.status(202);
    return publicOperation(op);
  });

  app.post<{ Params: { id: string } }>("/disclosures/:id/status", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const access = await disclosureAccess(ctx, s, req.params.id);
    const body = parseBody(z.strictObject({ signed: signedStatementSchema }), req.body);
    const accepted = await acceptStatement(ctx, body.signed, "status", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const d = access.disclosure;
    const [latest] = d.latestVersionId ? await ctx.db.select().from(versions).where(eq(versions.id, d.latestVersionId)) : [];
    if (b.disclosureId !== d.id || b.officeId !== d.officeId || b.versionDigest !== latest?.versionDigest || b.expectedEventSeq !== d.eventSeq) {
      throw new ApiError("STALE", "This disclosure changed. Refresh before changing its status.");
    }
    const officeRole = access.roles.has("admin") || access.roles.has("intake");
    if (b.status === "withdraw" && !access.isAuthor) throw forbidden();
    if ((b.status === "close" || b.status === "reopen") && !officeRole) throw forbidden();
    if (b.status === "reopen" && d.workflowState !== "closed") throw new ApiError("CONFLICT", "Only a closed disclosure can be reopened.");
    if (d.workflowState === "withdrawn") throw new ApiError("CONFLICT", "This disclosure was withdrawn.");
    const next = b.status === "close" ? "closed" : b.status === "withdraw" ? "withdrawn" : "in_review";
    const { appendEvent } = await import("../events.ts");
    await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      await tx.update(disclosures).set({ workflowState: next }).where(eq(disclosures.id, d.id));
      await appendEvent(tx, { officeId: d.officeId, disclosureId: d.id, eventType: `disclosure_${b.status === "withdraw" ? "withdrawn" : b.status === "close" ? "closed" : "reopened"}`, actorLinkId: s.link.id, versionId: latest?.id ?? null, statementId });
    });
    return disclosureDetail(ctx, s, d.id);
  });

  app.post("/objects/uploads", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const s = await requireSession(ctx, req);
    const body = parseBody(
      z.strictObject({ kind: z.enum(["draft", "disclosure", "grant", "feedback"]), byteLength: z.number().int().min(1).max(ctx.config.MAX_ENVELOPE_BYTES), ciphertextHash: hex32, officeId: uuid.nullable() }),
      req.body,
    );
    const staged = await ctx.db.select().from(objects).where(and(eq(objects.ownerUserId, s.userId), eq(objects.state, "staged")));
    if (staged.length >= 5) throw new ApiError("RATE_LIMITED", "Too many uploads in progress. Finish or wait for them to expire.", true);
    const token = randomBytes(32).toString("base64url");
    const [o] = await ctx.db
      .insert(objects)
      .values({
        officeId: body.officeId,
        ownerUserId: s.userId,
        storageKey: `${body.kind}/${crypto.randomUUID()}`,
        kind: body.kind,
        ciphertextHash: body.ciphertextHash,
        byteLength: body.byteLength,
        state: "staged",
        uploadTokenHash: createHash("sha256").update(token).digest("hex"),
        deleteAfter: new Date(Date.now() + 24 * 3600 * 1000),
      })
      .returning();
    reply.status(201);
    return { objectId: (o as { id: string }).id, uploadToken: token, uploadUrl: `/api/v1/objects/${(o as { id: string }).id}/content` };
  });

  /**
   * The upload token is a single-use, 32-byte capability bound to one staged
   * object, its size and digest. It is enough on its own, so the browser can
   * send large envelopes straight to the API instead of through the web
   * host's proxy. With a session, the owner must also match.
   */
  app.put<{ Params: { id: string } }>("/objects/:id/content", { bodyLimit: LIMITS.maxEnvelopeBytes + 1024 }, async (req) => {
    if (!uuid.safeParse(req.params.id).success) throw notFound();
    const s = await readSession(ctx, req);
    const token = req.headers["x-upload-token"];
    const [o] = await ctx.db.select().from(objects).where(eq(objects.id, req.params.id));
    if (!o || (s && o.ownerUserId !== s.userId)) throw notFound();
    if (o.state !== "staged" || typeof token !== "string" || createHash("sha256").update(token).digest("hex") !== o.uploadTokenHash) {
      throw new ApiError("CONFLICT", "This upload capability was already used or is invalid.");
    }
    const bytes = new Uint8Array(req.body as Buffer);
    if (bytes.length !== o.byteLength || H(DOMAINS.envelope, bytes) !== o.ciphertextHash) {
      await ctx.db.update(objects).set({ state: "deleted", uploadTokenHash: null }).where(eq(objects.id, o.id));
      throw new ApiError("VALIDATION", "Uploaded ciphertext does not match its declared size and digest. Upload again.");
    }
    await putCiphertext(ctx, o.storageKey, bytes);
    await ctx.db.update(objects).set({ state: "uploaded", uploadTokenHash: null, verifiedAt: new Date() }).where(eq(objects.id, o.id));
    return { objectId: o.id, state: "uploaded", ciphertextHash: o.ciphertextHash, byteLength: o.byteLength };
  });

  app.get<{ Params: { id: string } }>("/objects/:id/content", { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } }, async (req, reply) => {
    const s = await requireSession(ctx, req);
    if (!uuid.safeParse(req.params.id).success) throw notFound();
    const [o] = await ctx.db.select().from(objects).where(eq(objects.id, req.params.id));
    if (!o || o.state === "deleted" || o.state === "deleting" || o.state === "staged") throw notFound();
    const linkId = s.link?.status === "active" ? s.link.id : null;
    let allowed = false;
    if (o.kind === "draft") allowed = o.ownerUserId === s.userId;
    else if (linkId && o.kind === "disclosure") {
      const [v] = await ctx.db.select().from(versions).where(eq(versions.objectId, o.id));
      if (v) {
        const [snap] = await ctx.db.select().from(recipientSnapshots).where(and(eq(recipientSnapshots.versionId, v.id), eq(recipientSnapshots.recipientLinkId, linkId)));
        const [d] = await ctx.db.select().from(disclosures).where(eq(disclosures.id, v.disclosureId));
        const roles = await activeRoles(ctx, v.officeId, linkId);
        allowed = !!snap && (d?.authorUserId === s.userId || roles.size > 0);
      } else allowed = o.ownerUserId === s.userId;
    } else if (linkId && o.kind === "grant") {
      const [g] = await ctx.db.select().from(accessGrants).where(and(eq(accessGrants.objectId, o.id), eq(accessGrants.recipientLinkId, linkId), eq(accessGrants.state, "active")));
      allowed = !!g || o.ownerUserId === s.userId;
    } else if (linkId && o.kind === "feedback") {
      const [f] = await ctx.db.select().from(feedback).where(eq(feedback.objectId, o.id));
      allowed = !!f && ((f.recipientLinkIds as string[]).includes(linkId) || f.authorLinkId === linkId);
    }
    if (!allowed) throw notFound();
    const bytes = await getCiphertext(ctx, o.storageKey);
    if (H(DOMAINS.envelope, bytes) !== o.ciphertextHash) throw new ApiError("INTERNAL", "Stored ciphertext failed its integrity check. Do not rely on it.");
    reply.header("content-type", "application/octet-stream").header("content-disposition", "attachment").header("x-ciphertext-hash", o.ciphertextHash);
    return Buffer.from(bytes);
  });

  app.post("/drafts", async (req, reply) => {
    const s = await requireSession(ctx, req);
    const body = parseBody(z.strictObject({ draftId: uuid, officeId: uuid, disclosureId: uuid.nullable(), revisionOfVersionId: uuid.nullable(), objectId: uuid }), req.body);
    const [o] = await ctx.db.select().from(objects).where(eq(objects.id, body.objectId));
    if (!o || o.ownerUserId !== s.userId || o.kind !== "draft" || o.state !== "uploaded") throw new ApiError("VALIDATION", "Upload the encrypted draft first.");
    const expires = new Date(Date.now() + ctx.config.RETENTION_DRAFT_DAYS * 86400_000);
    const [d] = await ctx.db
      .insert(drafts)
      .values({ id: body.draftId, ownerUserId: s.userId, officeId: body.officeId, disclosureId: body.disclosureId, revisionOfVersionId: body.revisionOfVersionId, objectId: o.id, expiresAt: expires })
      .returning();
    await ctx.db.update(objects).set({ state: "committed", deleteAfter: expires }).where(eq(objects.id, o.id));
    reply.status(201);
    return d;
  });

  app.get("/drafts", async (req) => {
    const s = await requireSession(ctx, req);
    const rows = await ctx.db.select().from(drafts).where(and(eq(drafts.ownerUserId, s.userId), gt(drafts.expiresAt, new Date()))).orderBy(desc(drafts.updatedAt));
    return { items: rows, nextCursor: null };
  });

  app.get<{ Params: { id: string } }>("/drafts/:id", async (req) => {
    const s = await requireSession(ctx, req);
    const [d] = await ctx.db.select().from(drafts).where(and(eq(drafts.id, req.params.id), eq(drafts.ownerUserId, s.userId)));
    if (!d) throw notFound();
    return d;
  });

  app.patch<{ Params: { id: string } }>("/drafts/:id", async (req) => {
    const s = await requireSession(ctx, req);
    const body = parseBody(z.strictObject({ objectId: uuid, expectedDraftSeq: z.number().int() }), req.body);
    const [o] = await ctx.db.select().from(objects).where(eq(objects.id, body.objectId));
    if (!o || o.ownerUserId !== s.userId || o.kind !== "draft" || o.state !== "uploaded") throw new ApiError("VALIDATION", "Upload the encrypted draft first.");
    const [prev] = await ctx.db.select().from(drafts).where(and(eq(drafts.id, req.params.id), eq(drafts.ownerUserId, s.userId)));
    if (!prev) throw notFound();
    const [d] = await ctx.db
      .update(drafts)
      .set({ objectId: o.id, draftSeq: prev.draftSeq + 1, updatedAt: new Date() })
      .where(and(eq(drafts.id, prev.id), eq(drafts.draftSeq, body.expectedDraftSeq)))
      .returning();
    if (!d) throw new ApiError("STALE", "This draft changed in another tab. Reload it before saving.");
    await ctx.db.update(objects).set({ state: "committed", deleteAfter: d.expiresAt }).where(eq(objects.id, o.id));
    await ctx.db.update(objects).set({ state: "deleting", deleteAfter: new Date() }).where(eq(objects.id, prev.objectId));
    return d;
  });

  app.delete<{ Params: { id: string } }>("/drafts/:id", async (req, reply) => {
    const s = await requireSession(ctx, req);
    const [d] = await ctx.db.delete(drafts).where(and(eq(drafts.id, req.params.id), eq(drafts.ownerUserId, s.userId))).returning();
    if (!d) throw notFound();
    await ctx.db.update(objects).set({ state: "deleting", deleteAfter: new Date() }).where(eq(objects.id, d.objectId));
    reply.status(204);
  });

}
