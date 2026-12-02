import { createHash } from "node:crypto";
import {
  accessGrants,
  accountLinks,
  acknowledgements,
  assignments,
  disclosures,
  feedback,
  keyCards,
  notifications,
  objects,
  statements,
  versions,
} from "@unveil/db";
import { signedStatementSchema, uuid } from "@unveil/shared";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { disclosureAccess, versionKeyAccess } from "../access.ts";
import type { AppContext } from "../context.ts";
import { ApiError, forbidden, notFound } from "../errors.ts";
import { appendEvent } from "../events.ts";
import { parseBody } from "../http.ts";
import { createOperation, findIdempotent, publicOperation } from "../operations.ts";
import { buildReceipt } from "../receipt.ts";
import { activeRoles, requireActiveLink, requireSession } from "../session.ts";
import { acceptStatement, expectedMemo, storeStatement } from "../signed.ts";
import { currentRoster } from "./offices.ts";
import { disclosureDetail } from "./disclosures.ts";

const requestHash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

async function loadVersion(ctx: AppContext, id: string) {
  if (!uuid.safeParse(id).success) throw notFound();
  const [v] = await ctx.db.select().from(versions).where(eq(versions.id, id));
  if (!v) throw notFound();
  return v;
}

export function reviewRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post<{ Params: { id: string } }>("/disclosures/:id/assignments", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const access = await disclosureAccess(ctx, s, req.params.id);
    if (!access.roles.has("admin") && !access.roles.has("intake")) throw forbidden("Only intake officers and administrators assign reviewers.");
    const body = parseBody(z.strictObject({ signed: signedStatementSchema }), req.body);
    const accepted = await acceptStatement(ctx, body.signed, "assignment", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const d = access.disclosure;
    const [latest] = d.latestVersionId ? await ctx.db.select().from(versions).where(eq(versions.id, d.latestVersionId)) : [];
    const cur = await currentRoster(ctx, d.officeId);
    if (b.disclosureId !== d.id || b.officeId !== d.officeId || b.versionDigest !== latest?.versionDigest || b.rosterDigest !== cur?.roster.rosterDigest || b.expectedEventSeq !== d.eventSeq) {
      throw new ApiError("STALE", "This disclosure changed. Refresh before assigning.");
    }
    const assigneeRoles = await activeRoles(ctx, d.officeId, b.assigneeLinkId);
    if (!assigneeRoles.has("reviewer")) throw new ApiError("VALIDATION", "The assignee is not an active reviewer of this office.");
    await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      const [existing] = await tx.select().from(assignments).where(and(eq(assignments.disclosureId, d.id), eq(assignments.reviewerLinkId, b.assigneeLinkId), eq(assignments.state, "active")));
      if (existing) throw new ApiError("CONFLICT", "This reviewer is already assigned.");
      await tx.insert(assignments).values({ officeId: d.officeId, disclosureId: d.id, reviewerLinkId: b.assigneeLinkId, statementId, state: "active" });
      if (d.workflowState === "awaiting_review") await tx.update(disclosures).set({ workflowState: "in_review" }).where(eq(disclosures.id, d.id));
      await appendEvent(tx, { officeId: d.officeId, disclosureId: d.id, eventType: "reviewer_assigned", actorLinkId: s.link.id, versionId: latest?.id ?? null, statementId });
    });
    reply.status(201);
    return disclosureDetail(ctx, s, d.id);
  });

  app.post<{ Params: { id: string } }>("/versions/:id/grants", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const v = await loadVersion(ctx, req.params.id);
    const access = await disclosureAccess(ctx, s, v.disclosureId);
    const body = parseBody(z.strictObject({ objectId: uuid, signed: signedStatementSchema, idempotencyKey: uuid }), req.body);
    const prior = await findIdempotent(ctx, s.userId, "grant", body.idempotencyKey, requestHash(body));
    if (prior) return publicOperation(prior);
    if (!access.isAuthor && !access.roles.has("admin") && !access.roles.has("intake") && !access.roles.has("reviewer")) throw forbidden();
    const keyAccess = await versionKeyAccess(ctx, v.id, s.link.id);
    const accepted = await acceptStatement(ctx, body.signed, "grant", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const sourceGrant = keyAccess.grants.find((g) => g.envelopeHash === b.sourceEnvelopeHash);
    const sourceIsOriginal = keyAccess.originalRecipient && b.sourceEnvelopeHash === v.envelopeHash;
    if (!sourceIsOriginal && !sourceGrant) throw forbidden("You can only grant access to a version you can open.");
    const [obj] = await ctx.db.select().from(objects).where(eq(objects.id, body.objectId));
    if (!obj || obj.ownerUserId !== s.userId || obj.kind !== "grant" || obj.state !== "uploaded" || obj.ciphertextHash !== b.newEnvelopeHash) {
      throw new ApiError("VALIDATION", "Upload the re-sealed envelope before signing the grant.");
    }
    const recipientRoles = await activeRoles(ctx, v.officeId, b.recipientLinkId);
    if (recipientRoles.size === 0) throw new ApiError("VALIDATION", "The recipient is not an active member of this office.");
    const [recipientLink] = await ctx.db.select().from(accountLinks).where(eq(accountLinks.id, b.recipientLinkId));
    const [card] = await ctx.db.select().from(keyCards).where(and(eq(keyCards.accountLinkId, b.recipientLinkId), eq(keyCards.status, "current")));
    const [sub] = await ctx.db.select().from(statements).where(eq(statements.id, v.submissionStatementId));
    const cur = await currentRoster(ctx, v.officeId);
    if (
      b.officeId !== v.officeId ||
      b.disclosureId !== v.disclosureId ||
      b.version !== v.versionNo ||
      b.versionDigest !== v.versionDigest ||
      b.recipientAddress !== recipientLink?.dedicatedAddress ||
      b.recipientCardDigest !== card?.cardDigest ||
      b.rosterDigest !== cur?.roster.rosterDigest ||
      b.originalSubmissionDigest !== sub?.payloadDigest
    ) {
      throw new ApiError("VALIDATION", "Grant statement does not match this version, recipient card or roster.");
    }
    const [already] = await ctx.db.select().from(accessGrants).where(and(eq(accessGrants.versionId, v.id), eq(accessGrants.recipientLinkId, b.recipientLinkId), eq(accessGrants.state, "active")));
    if (already) throw new ApiError("CONFLICT", "This recipient already has access to this version.");
    const op = await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      return createOperation(tx, {
        userId: s.userId,
        officeId: v.officeId,
        targetId: v.id,
        type: "grant",
        idempotencyKey: body.idempotencyKey,
        requestHash: requestHash(body),
        statementId,
        objectId: obj.id,
        context: {
          grantId: b.grantId,
          versionId: v.id,
          disclosureId: v.disclosureId,
          officeId: v.officeId,
          sourceLinkId: s.link.id,
          recipientLinkId: b.recipientLinkId,
          sourceObjectId: sourceGrant?.objectId ?? v.objectId,
          objectId: obj.id,
          envelopeHash: b.newEnvelopeHash,
        },
        memo: expectedMemo("grant", accepted),
        signer: s.link.dedicatedAddress,
        action: "grant",
      });
    });
    reply.status(202);
    return publicOperation(op);
  });

  app.post<{ Params: { id: string } }>("/grants/:id/revoke", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const [g] = await ctx.db.select().from(accessGrants).where(eq(accessGrants.id, req.params.id));
    if (!g) throw notFound();
    const roles = await activeRoles(ctx, g.officeId, s.link.id);
    if (!roles.has("admin")) throw forbidden("Only administrators can remove future access.");
    const [v] = await ctx.db.select().from(versions).where(eq(versions.id, g.versionId));
    await ctx.db.transaction(async (tx) => {
      await tx.update(accessGrants).set({ state: "revoked", revokedAt: new Date() }).where(and(eq(accessGrants.id, g.id), eq(accessGrants.state, "active")));
      await appendEvent(tx, { officeId: g.officeId, disclosureId: v?.disclosureId as string, eventType: "access_revoked", actorLinkId: s.link.id, versionId: g.versionId, reasonCode: "FUTURE_DELIVERY_DISABLED" });
    });
    return { id: g.id, state: "revoked", note: "This prevents new downloads. It does not erase copies already decrypted." };
  });

  app.post<{ Params: { id: string } }>("/versions/:id/feedback", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const v = await loadVersion(ctx, req.params.id);
    const access = await disclosureAccess(ctx, s, v.disclosureId);
    const body = parseBody(z.strictObject({ feedbackId: uuid, objectId: uuid, recipientLinkIds: z.array(uuid).min(1).max(16), signed: signedStatementSchema }), req.body);
    const accepted = await acceptStatement(ctx, body.signed, "feedback", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const reviewerCapable = access.roles.has("reviewer") || access.roles.has("intake") || access.roles.has("admin");
    if (!access.isAuthor && !reviewerCapable) throw forbidden();
    if (b.feedbackType === "revision_request" && !reviewerCapable) throw forbidden("Only reviewers can request a revision.");
    const [obj] = await ctx.db.select().from(objects).where(eq(objects.id, body.objectId));
    if (!obj || obj.ownerUserId !== s.userId || obj.kind !== "feedback" || obj.state !== "uploaded" || obj.ciphertextHash !== b.feedbackEnvelopeHash) {
      throw new ApiError("VALIDATION", "Upload the encrypted feedback before signing it.");
    }
    const cards = await ctx.db.select().from(keyCards).where(and(inArray(keyCards.accountLinkId, body.recipientLinkIds), eq(keyCards.status, "current")));
    const { DOMAINS, Hjson } = await import("@unveil/shared");
    const setDigest = Hjson(DOMAINS.recipients, [...cards].sort((x, y) => (x.address < y.address ? -1 : 1)).map((c) => ({ address: c.address, cardDigest: c.cardDigest })));
    const cur = await currentRoster(ctx, v.officeId);
    if (
      cards.length !== body.recipientLinkIds.length ||
      !body.recipientLinkIds.includes(s.link.id) ||
      b.feedbackEnvelopeHash !== obj.ciphertextHash ||
      b.recipientSetDigest !== setDigest ||
      b.versionDigest !== v.versionDigest ||
      b.version !== v.versionNo ||
      b.disclosureId !== v.disclosureId ||
      b.officeId !== v.officeId ||
      b.rosterDigest !== cur?.roster.rosterDigest
    ) {
      throw new ApiError("VALIDATION", "Feedback statement does not match the version, recipients or envelope.");
    }
    const [d] = await ctx.db.select().from(disclosures).where(eq(disclosures.id, v.disclosureId));
    if (!body.recipientLinkIds.includes(d?.authorLinkId as string)) throw new ApiError("VALIDATION", "Feedback must be encrypted to the researcher.");
    await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      await tx.insert(feedback).values({ id: body.feedbackId, officeId: v.officeId, versionId: v.id, authorLinkId: s.link.id, objectId: obj.id, statementId, type: b.feedbackType, recipientLinkIds: body.recipientLinkIds });
      await tx.update(objects).set({ state: "committed", deleteAfter: null }).where(eq(objects.id, obj.id));
      if (b.feedbackType === "revision_request" && d?.latestVersionId === v.id) {
        await tx.update(disclosures).set({ workflowState: "revision_requested" }).where(eq(disclosures.id, v.disclosureId));
      }
      await appendEvent(tx, { officeId: v.officeId, disclosureId: v.disclosureId, eventType: b.feedbackType === "revision_request" ? "revision_requested" : "comment_added", actorLinkId: s.link.id, versionId: v.id, statementId });
    });
    reply.status(201);
    return { id: body.feedbackId };
  });

  app.post<{ Params: { id: string } }>("/versions/:id/acknowledgements", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const v = await loadVersion(ctx, req.params.id);
    const access = await disclosureAccess(ctx, s, v.disclosureId);
    const body = parseBody(z.strictObject({ signed: signedStatementSchema, idempotencyKey: uuid }), req.body);
    const prior = await findIdempotent(ctx, s.userId, "acknowledgement", body.idempotencyKey, requestHash(body));
    if (prior) return publicOperation(prior);
    if (access.isAuthor && !access.roles.size) throw forbidden("You cannot acknowledge your own submission.");
    const reviewerCapable = (access.roles.has("reviewer") && access.assigned) || access.roles.has("intake") || access.roles.has("admin");
    if (!reviewerCapable) throw forbidden("Only an assigned reviewer or intake officer can acknowledge.");
    if (access.disclosure.latestVersionId !== v.id) throw new ApiError("STALE", "A newer version was submitted. Review it before acknowledging.");
    if (access.disclosure.authorLinkId === s.link.id) throw forbidden("You cannot acknowledge your own submission.");
    const keyAccess = await versionKeyAccess(ctx, v.id, s.link.id);
    const accepted = await acceptStatement(ctx, body.signed, "acknowledgement", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const grant = b.reviewerGrantId ? keyAccess.grants.find((g) => g.id === b.reviewerGrantId) : undefined;
    const openedOk = grant ? grant.envelopeHash === b.openedEnvelopeHash : keyAccess.originalRecipient && b.openedEnvelopeHash === v.envelopeHash;
    if (!openedOk) throw new ApiError("VALIDATION", "You are assigned but do not have an encryption grant for this version.");
    const [sub] = await ctx.db.select().from(statements).where(eq(statements.id, v.submissionStatementId));
    const { chainAnchors } = await import("@unveil/db");
    const [subAnchor] = await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, v.anchorId));
    const cur = await currentRoster(ctx, v.officeId);
    if (
      b.officeId !== v.officeId ||
      b.disclosureId !== v.disclosureId ||
      b.version !== v.versionNo ||
      b.versionDigest !== v.versionDigest ||
      b.originalEnvelopeHash !== v.envelopeHash ||
      b.submissionStatementDigest !== sub?.payloadDigest ||
      b.submissionTxHash !== subAnchor?.txHash ||
      b.reviewerRosterDigest !== cur?.roster.rosterDigest ||
      accepted.statement.accountLinkId !== s.link.id
    ) {
      throw new ApiError("VALIDATION", "Receipt does not match this version.");
    }
    const op = await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      return createOperation(tx, {
        userId: s.userId,
        officeId: v.officeId,
        targetId: v.id,
        type: "acknowledgement",
        idempotencyKey: body.idempotencyKey,
        requestHash: requestHash(body),
        statementId,
        context: { versionId: v.id, disclosureId: v.disclosureId, officeId: v.officeId, reviewerLinkId: s.link.id, grantId: grant?.id ?? null, openedObjectId: grant?.objectId ?? v.objectId },
        memo: expectedMemo("acknowledgement", accepted),
        signer: s.link.dedicatedAddress,
        action: "acknowledgement",
      });
    });
    reply.status(202);
    return publicOperation(op);
  });

  app.get<{ Params: { id: string }; Querystring: { acknowledgementId?: string } }>("/versions/:id/receipt", async (req) => {
    const s = await requireSession(ctx, req);
    const v = await loadVersion(ctx, req.params.id);
    await disclosureAccess(ctx, s, v.disclosureId);
    let ackId = req.query.acknowledgementId ?? null;
    if (ackId && !uuid.safeParse(ackId).success) throw notFound();
    if (!ackId) {
      const [latestAck] = await ctx.db
        .select()
        .from(acknowledgements)
        .where(and(eq(acknowledgements.versionId, v.id), inArray(acknowledgements.state, ["confirmed_current", "confirmed_historic"])))
        .orderBy(desc(acknowledgements.createdAt))
        .limit(1);
      ackId = latestAck?.id ?? null;
    }
    return buildReceipt(ctx, v.id, ackId);
  });

  app.get<{ Querystring: { unread?: string } }>("/notifications", async (req) => {
    const s = await requireSession(ctx, req);
    const { events, disclosures: ds } = await import("@unveil/db");
    const rows = await ctx.db
      .select({ n: notifications, eventType: events.eventType, ref: ds.opaqueReference, versionId: events.versionId })
      .from(notifications)
      .innerJoin(events, eq(events.id, notifications.eventId))
      .leftJoin(ds, eq(ds.id, notifications.disclosureId))
      .where(and(eq(notifications.userId, s.userId), req.query.unread === "true" ? isNull(notifications.readAt) : undefined))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    return {
      items: rows.map((r) => ({ id: r.n.id, type: r.eventType, disclosureId: r.n.disclosureId, officeId: r.n.officeId, opaqueReference: r.ref, readAt: r.n.readAt, createdAt: r.n.createdAt })),
      unread: rows.filter((r) => !r.n.readAt).length,
      nextCursor: null,
    };
  });

  app.patch<{ Params: { id: string } }>("/notifications/:id/read", async (req) => {
    const s = await requireSession(ctx, req);
    await ctx.db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.id, req.params.id), eq(notifications.userId, s.userId)));
    return { id: req.params.id };
  });

}
