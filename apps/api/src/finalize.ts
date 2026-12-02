import {
  accessGrants,
  accountLinks,
  acknowledgements,
  chainAnchors,
  disclosures,
  keyCards,
  memberships,
  objects,
  officePolicies,
  offices,
  operations,
  recipientSnapshots,
  reservations,
  rosters,
  versions,
} from "@unveil/db";
import { checkAnchor } from "@unveil/qorechain";
import type { Policy, Roster } from "@unveil/shared";
import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { AppContext } from "./context.ts";
import { appendEvent, type Tx } from "./events.ts";

export type OperationRow = typeof operations.$inferSelect;

class WorkflowConflict extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "WorkflowConflict";
  }
}

export interface RosterContext {
  officeId: string;
  sequence: number;
  roster: Roster;
  policy: Policy;
  rosterDigest: string;
  policyDigest: string;
  previousRosterId: string | null;
}

async function finalizeRoster(tx: Tx, op: OperationRow, anchorId: string): Promise<void> {
  const c = op.context as RosterContext;
  const [office] = await tx.select().from(offices).where(eq(offices.id, c.officeId)).for("update");
  if (!office) throw new WorkflowConflict("OFFICE_MISSING");
  if ((office.currentRosterId ?? null) !== c.previousRosterId) throw new WorkflowConflict("ROSTER_SUPERSEDED");
  let [policy] = await tx.select().from(officePolicies).where(eq(officePolicies.policyDigest, c.policyDigest));
  if (!policy) {
    [policy] = await tx
      .insert(officePolicies)
      .values({ officeId: c.officeId, sequence: c.policy.sequence, policy: c.policy, policyDigest: c.policyDigest })
      .returning();
  }
  const [roster] = await tx
    .insert(rosters)
    .values({
      officeId: c.officeId,
      sequence: c.sequence,
      previousDigest: c.roster.previousRosterDigest,
      policyId: (policy as { id: string }).id,
      roster: c.roster,
      rosterDigest: c.rosterDigest,
      statementId: op.statementId,
      anchorId,
      status: "active",
    })
    .returning({ id: rosters.id });
  const rosterId = (roster as { id: string }).id;
  if (c.previousRosterId) await tx.update(rosters).set({ status: "superseded" }).where(eq(rosters.id, c.previousRosterId));

  const wanted = new Set(c.roster.members.flatMap((m) => m.roles.map((r) => `${m.linkId}:${r}`)));
  const existing = await tx
    .select()
    .from(memberships)
    .where(and(eq(memberships.officeId, c.officeId), eq(memberships.status, "active")));
  for (const m of existing) {
    if (!wanted.has(`${m.accountLinkId}:${m.role}`)) {
      await tx.update(memberships).set({ status: "revoked", revokedRosterId: rosterId }).where(eq(memberships.id, m.id));
    }
  }
  const keptLinks = new Set(c.roster.members.map((m) => m.linkId));
  const removedLinks = [...new Set(existing.map((m) => m.accountLinkId))].filter((id) => !keptLinks.has(id));
  if (removedLinks.length > 0) {
    const revoked = await tx
      .update(accessGrants)
      .set({ state: "revoked", revokedAt: new Date() })
      .where(and(eq(accessGrants.officeId, c.officeId), inArray(accessGrants.recipientLinkId, removedLinks), eq(accessGrants.state, "active")))
      .returning({ versionId: accessGrants.versionId });
    for (const g of revoked) {
      const [v] = await tx.select({ disclosureId: versions.disclosureId }).from(versions).where(eq(versions.id, g.versionId));
      if (v) await appendEvent(tx, { officeId: c.officeId, disclosureId: v.disclosureId, eventType: "access_revoked", versionId: g.versionId, statementId: op.statementId, reasonCode: "MEMBER_REMOVED" });
    }
  }
  const have = new Set(existing.map((m) => `${m.accountLinkId}:${m.role}`));
  for (const m of c.roster.members) {
    for (const role of m.roles) {
      if (!have.has(`${m.linkId}:${role}`)) {
        await tx.insert(memberships).values({ officeId: c.officeId, accountLinkId: m.linkId, role, status: "active", joinedRosterId: rosterId });
      }
    }
  }
  await tx
    .update(offices)
    .set({ currentRosterId: rosterId, active: office.rootAnchorId !== null ? c.policy.acceptingDisclosures : office.active })
    .where(eq(offices.id, c.officeId));
}

async function finalizeOfficeRoot(tx: Tx, op: OperationRow, anchorId: string): Promise<void> {
  const { officeId } = op.context as { officeId: string };
  const [office] = await tx.select().from(offices).where(eq(offices.id, officeId)).for("update");
  if (!office) throw new WorkflowConflict("OFFICE_MISSING");
  let accepting = false;
  if (office.currentRosterId) {
    const [r] = await tx.select().from(rosters).where(eq(rosters.id, office.currentRosterId));
    const [p] = r ? await tx.select().from(officePolicies).where(eq(officePolicies.id, r.policyId)) : [];
    accepting = (p?.policy as Policy | undefined)?.acceptingDisclosures ?? false;
  }
  await tx.update(offices).set({ rootAnchorId: anchorId, active: accepting }).where(eq(offices.id, officeId));
}

async function finalizeAccountLink(tx: Tx, op: OperationRow, anchorId: string): Promise<void> {
  const { linkId } = op.context as { linkId: string };
  const [link] = await tx.select().from(accountLinks).where(eq(accountLinks.id, linkId)).for("update");
  if (!link || link.status !== "pending") throw new WorkflowConflict("LINK_NOT_PENDING");
  await tx
    .update(accountLinks)
    .set({ status: "retired", retiredAt: new Date() })
    .where(and(eq(accountLinks.userId, link.userId), eq(accountLinks.status, "active")));
  await tx.update(accountLinks).set({ status: "active", anchorId }).where(eq(accountLinks.id, linkId));
}

export interface SubmissionContext {
  disclosureId: string;
  officeId: string;
  reservationId: string;
  objectId: string;
  version: number;
  versionDigest: string;
  parentDigest: string | null;
  envelopeHash: string;
  recipientSetDigest: string;
  authorLinkId: string;
}

async function finalizeSubmission(tx: Tx, op: OperationRow, anchorId: string): Promise<void> {
  const c = op.context as SubmissionContext;
  const [d] = await tx.select().from(disclosures).where(eq(disclosures.id, c.disclosureId)).for("update");
  if (!d) throw new WorkflowConflict("DISCLOSURE_MISSING");
  if (d.workflowState === "withdrawn" || d.workflowState === "closed") throw new WorkflowConflict("DISCLOSURE_CLOSED");
  const [res] = await tx.select().from(reservations).where(eq(reservations.id, c.reservationId)).for("update");
  if (!res || (res.state !== "active" && res.state !== "expired")) throw new WorkflowConflict("RESERVATION_NOT_ACTIVE");
  const [latest] = d.latestVersionId ? await tx.select().from(versions).where(eq(versions.id, d.latestVersionId)) : [];
  if ((latest?.versionDigest ?? null) !== c.parentDigest || (latest?.versionNo ?? 0) + 1 !== c.version) {
    throw new WorkflowConflict("PARENT_NOT_LATEST");
  }
  const [office] = await tx.select().from(offices).where(eq(offices.id, c.officeId));
  if (!office || office.currentRosterId !== res.rosterId) throw new WorkflowConflict("ROSTER_CHANGED_BEFORE_FINALIZATION");
  const [author] = await tx.select().from(accountLinks).where(eq(accountLinks.id, c.authorLinkId));
  if (!author || author.status !== "active") throw new WorkflowConflict("AUTHOR_LINK_NOT_ACTIVE");
  const cardIds = res.recipientCardIds as string[];
  const cards = await tx.select().from(keyCards).where(inArray(keyCards.id, cardIds));
  if (cards.length !== cardIds.length || cards.some((k) => k.status !== "current")) throw new WorkflowConflict("RECIPIENT_KEY_CHANGED");

  const [v] = await tx
    .insert(versions)
    .values({
      officeId: c.officeId,
      disclosureId: c.disclosureId,
      versionNo: c.version,
      predecessorId: latest?.id ?? null,
      versionDigest: c.versionDigest,
      parentDigest: c.parentDigest,
      envelopeHash: c.envelopeHash,
      objectId: c.objectId,
      submissionStatementId: op.statementId,
      anchorId,
      rosterId: res.rosterId,
      policyId: res.policyId,
      recipientSetDigest: c.recipientSetDigest,
    })
    .returning({ id: versions.id });
  const versionId = (v as { id: string }).id;
  const roster = (await tx.select().from(rosters).where(eq(rosters.id, res.rosterId)))[0]?.roster as Roster;
  for (const card of cards) {
    const member = roster.members.find((m) => m.linkId === card.accountLinkId);
    await tx.insert(recipientSnapshots).values({
      officeId: c.officeId,
      reservationId: res.id,
      versionId,
      recipientLinkId: card.accountLinkId,
      cardId: card.id,
      roleAtSeal: card.accountLinkId === c.authorLinkId ? "author" : (member?.roles.join(",") ?? "contributor"),
      observedHeight: card.observedHeight,
    });
  }
  await tx.update(reservations).set({ state: "consumed" }).where(eq(reservations.id, res.id));
  await tx.update(objects).set({ state: "committed", verifiedAt: new Date(), deleteAfter: null }).where(eq(objects.id, c.objectId));
  await tx
    .update(acknowledgements)
    .set({ state: "confirmed_historic" })
    .where(and(eq(acknowledgements.state, "confirmed_current"), sql`${acknowledgements.versionId} IN (SELECT id FROM versions WHERE disclosure_id = ${c.disclosureId})`));
  await tx.update(disclosures).set({ latestVersionId: versionId, workflowState: "awaiting_review" }).where(eq(disclosures.id, c.disclosureId));
  await appendEvent(tx, {
    officeId: c.officeId,
    disclosureId: c.disclosureId,
    eventType: c.version === 1 ? "version_submitted" : "revision_submitted",
    actorLinkId: c.authorLinkId,
    versionId,
    statementId: op.statementId,
  });
}

export interface AcknowledgementContext {
  versionId: string;
  disclosureId: string;
  officeId: string;
  reviewerLinkId: string;
  grantId: string | null;
  openedObjectId: string;
}

async function finalizeAcknowledgement(tx: Tx, op: OperationRow, anchorId: string): Promise<void> {
  const c = op.context as AcknowledgementContext;
  const [d] = await tx.select().from(disclosures).where(eq(disclosures.id, c.disclosureId)).for("update");
  if (!d) throw new WorkflowConflict("DISCLOSURE_MISSING");
  const [office] = await tx.select().from(offices).where(eq(offices.id, c.officeId));
  const roles = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.officeId, c.officeId), eq(memberships.accountLinkId, c.reviewerLinkId), eq(memberships.status, "active")));
  if (!roles.some((r) => r.role === "reviewer" || r.role === "intake" || r.role === "admin")) {
    throw new WorkflowConflict("REVIEWER_NOT_AUTHORIZED_AT_FINALIZATION");
  }
  const isLatest = d.latestVersionId === c.versionId;
  await tx.insert(acknowledgements).values({
    officeId: c.officeId,
    versionId: c.versionId,
    reviewerLinkId: c.reviewerLinkId,
    grantId: c.grantId,
    statementId: op.statementId,
    anchorId,
    rosterId: office?.currentRosterId as string,
    state: isLatest ? "confirmed_current" : "confirmed_historic",
  });
  if (isLatest && d.workflowState !== "closed" && d.workflowState !== "withdrawn") {
    await tx.update(disclosures).set({ workflowState: "acknowledged" }).where(eq(disclosures.id, c.disclosureId));
  }
  await appendEvent(tx, {
    officeId: c.officeId,
    disclosureId: c.disclosureId,
    eventType: isLatest ? "version_acknowledged" : "historic_acknowledgement",
    actorLinkId: c.reviewerLinkId,
    versionId: c.versionId,
    statementId: op.statementId,
  });
}

export interface GrantContext {
  grantId: string;
  versionId: string;
  disclosureId: string;
  officeId: string;
  sourceLinkId: string;
  recipientLinkId: string;
  sourceObjectId: string;
  objectId: string;
  envelopeHash: string;
}

async function finalizeGrant(tx: Tx, op: OperationRow, anchorId: string): Promise<void> {
  const c = op.context as GrantContext;
  const [office] = await tx.select().from(offices).where(eq(offices.id, c.officeId));
  const recipientRoles = await tx
    .select()
    .from(memberships)
    .where(and(eq(memberships.officeId, c.officeId), eq(memberships.accountLinkId, c.recipientLinkId), eq(memberships.status, "active")));
  if (recipientRoles.length === 0) throw new WorkflowConflict("GRANT_RECIPIENT_NOT_MEMBER");
  await tx.insert(accessGrants).values({
    id: c.grantId,
    officeId: c.officeId,
    versionId: c.versionId,
    sourceLinkId: c.sourceLinkId,
    recipientLinkId: c.recipientLinkId,
    sourceObjectId: c.sourceObjectId,
    objectId: c.objectId,
    envelopeHash: c.envelopeHash,
    statementId: op.statementId,
    anchorId,
    rosterId: office?.currentRosterId as string,
    state: "active",
  });
  await tx.update(objects).set({ state: "committed", verifiedAt: new Date(), deleteAfter: null }).where(eq(objects.id, c.objectId));
  await appendEvent(tx, {
    officeId: c.officeId,
    disclosureId: c.disclosureId,
    eventType: "access_granted",
    actorLinkId: c.sourceLinkId,
    versionId: c.versionId,
    statementId: op.statementId,
  });
}

const FINALIZERS: Record<OperationRow["operationType"], (tx: Tx, op: OperationRow, anchorId: string) => Promise<void>> = {
  "account-link": finalizeAccountLink,
  "office-root": finalizeOfficeRoot,
  roster: finalizeRoster,
  submission: finalizeSubmission,
  acknowledgement: finalizeAcknowledgement,
  grant: finalizeGrant,
};

const backoffMs = (attempt: number) => Math.min(30_000, 3_000 * 2 ** Math.min(attempt, 4)) + Math.floor(Math.random() * 1000);

/**
 * Reconcile one operation with the chain. Never broadcasts anything: an
 * unknown outcome stays pending until the exact transaction is found or
 * proven rejected.
 */
export async function reconcileOperation(ctx: AppContext, opId: string): Promise<OperationRow> {
  const [op] = await ctx.db.select().from(operations).where(eq(operations.id, opId));
  if (!op) throw new Error("OPERATION_MISSING");
  if (!op.anchorId || !["pending", "broadcast_unknown", "confirmed"].includes(op.state)) return op;
  const [anchor] = await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, op.anchorId));
  if (!anchor) return op;
  const result = await checkAnchor(ctx.chain, { txHash: anchor.txHash, signer: anchor.expectedSigner, memo: anchor.expectedMemo });
  const now = new Date();
  if (result.status === "pending" || result.status === "indeterminate") {
    const reason = result.status === "indeterminate" ? result.reason : null;
    await ctx.db.update(chainAnchors).set({ status: result.status === "pending" ? "pending" : "indeterminate", lastError: reason, observedAt: now }).where(eq(chainAnchors.id, anchor.id));
    const age = now.getTime() - op.createdAt.getTime();
    const [updated] = await ctx.db
      .update(operations)
      .set({
        attemptCount: op.attemptCount + 1,
        nextCheckAt: new Date(now.getTime() + backoffMs(op.attemptCount)),
        lastErrorCode: reason ?? (age > 10 * 60_000 ? "CONFIRMATION_DELAYED" : null),
        updatedAt: now,
      })
      .where(eq(operations.id, op.id))
      .returning();
    return updated as OperationRow;
  }
  if (result.status === "rejected") {
    await ctx.db.update(chainAnchors).set({ status: "rejected", lastError: result.reason, observedAt: now }).where(eq(chainAnchors.id, anchor.id));
    const [updated] = await ctx.db
      .update(operations)
      .set({ state: "failed", lastErrorCode: result.reason, updatedAt: now })
      .where(eq(operations.id, op.id))
      .returning();
    return updated as OperationRow;
  }
  await ctx.db
    .update(chainAnchors)
    .set({
      status: "confirmed",
      height: result.height,
      blockTime: result.blockTime,
      observedVia: result.observedVia,
      corroborated: result.corroborated,
      observedAt: now,
      lastError: null,
    })
    .where(eq(chainAnchors.id, anchor.id));
  try {
    return await ctx.db.transaction(async (tx) => {
      const [locked] = await tx.select().from(operations).where(eq(operations.id, op.id)).for("update");
      if (!locked || locked.state === "finalized") return locked as OperationRow;
      await FINALIZERS[locked.operationType](tx, locked, anchor.id);
      const [updated] = await tx.update(operations).set({ state: "finalized", updatedAt: now, lastErrorCode: null }).where(eq(operations.id, op.id)).returning();
      return updated as OperationRow;
    });
  } catch (err) {
    if (!(err instanceof WorkflowConflict)) throw err;
    await ctx.db.update(chainAnchors).set({ status: "orphaned", lastError: err.code }).where(eq(chainAnchors.id, anchor.id));
    const [updated] = await ctx.db
      .update(operations)
      .set({ state: "orphaned", lastErrorCode: err.code, updatedAt: now })
      .where(eq(operations.id, op.id))
      .returning();
    return updated as OperationRow;
  }
}

export async function dueOperations(ctx: AppContext, limit = 20): Promise<string[]> {
  const rows = await ctx.db
    .select({ id: operations.id })
    .from(operations)
    .where(and(or(eq(operations.state, "pending"), eq(operations.state, "broadcast_unknown")), lte(operations.nextCheckAt, new Date())))
    .limit(limit);
  return rows.map((r) => r.id);
}
