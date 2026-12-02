import {
  accessGrants,
  accountLinks,
  acknowledgements,
  chainAnchors,
  disclosures,
  keyCards,
  officePolicies,
  offices,
  recipientSnapshots,
  rosters,
  statements,
  versions,
} from "@unveil/db";
import { receiptSchema, type AnchoredStatement, type Receipt } from "@unveil/shared";
import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { AppContext } from "./context.ts";
import { ApiError } from "./errors.ts";

async function anchored(ctx: AppContext, statementId: string, anchorId: string | null): Promise<AnchoredStatement | null> {
  if (!anchorId) return null;
  const [st] = await ctx.db.select().from(statements).where(eq(statements.id, statementId));
  const [a] = await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, anchorId));
  if (!st || !a || a.status !== "confirmed" || a.height === null) return null;
  return {
    signed: { payload: st.payload, signatures: st.signatures as AnchoredStatement["signed"]["signatures"] },
    anchor: { txHash: a.txHash, height: a.height.toString(), blockTime: a.blockTime ?? "", signer: a.expectedSigner, memo: a.expectedMemo, observedVia: a.observedVia ?? ctx.chain.rest },
  };
}

/**
 * The portable receipt carries only public evidence and signed records: no
 * research, filenames or titles. It is checked against the schema before it
 * leaves the service, so the verifier sees exactly what we would accept.
 */
export async function buildReceipt(ctx: AppContext, versionId: string, acknowledgementId: string | null): Promise<Receipt> {
  const [v] = await ctx.db.select().from(versions).where(eq(versions.id, versionId));
  if (!v) throw new ApiError("NOT_FOUND", "Version not found.");
  const [d] = await ctx.db.select().from(disclosures).where(eq(disclosures.id, v.disclosureId));
  const [office] = await ctx.db.select().from(offices).where(eq(offices.id, v.officeId));
  if (!d || !office) throw new ApiError("NOT_FOUND", "Disclosure not found.");
  const officeRoot = await anchored(ctx, office.rootStatementId, office.rootAnchorId);
  const submission = await anchored(ctx, v.submissionStatementId, v.anchorId);
  if (!officeRoot || !submission) throw new ApiError("CONFLICT", "Chain evidence for this version is not confirmed yet.", true);

  let ack: typeof acknowledgements.$inferSelect | undefined;
  if (acknowledgementId) {
    [ack] = await ctx.db.select().from(acknowledgements).where(and(eq(acknowledgements.id, acknowledgementId), eq(acknowledgements.versionId, v.id)));
    if (!ack) throw new ApiError("NOT_FOUND", "Acknowledgement not found for this version.");
  }
  const acknowledgement = ack ? await anchored(ctx, ack.statementId, ack.anchorId) : null;
  const grantRow = ack?.grantId ? (await ctx.db.select().from(accessGrants).where(eq(accessGrants.id, ack.grantId)))[0] : undefined;
  const grant = grantRow ? await anchored(ctx, grantRow.statementId, grantRow.anchorId) : null;

  const maxRosterId = ack?.rosterId ?? v.rosterId;
  const [maxRoster] = await ctx.db.select().from(rosters).where(eq(rosters.id, maxRosterId));
  const rosterRows = await ctx.db
    .select()
    .from(rosters)
    .where(and(eq(rosters.officeId, office.id), lte(rosters.sequence, maxRoster?.sequence ?? 1)))
    .orderBy(asc(rosters.sequence));
  const rosterEntries = [];
  for (const r of rosterRows) {
    const [p] = await ctx.db.select().from(officePolicies).where(eq(officePolicies.id, r.policyId));
    const st = await anchored(ctx, r.statementId, r.anchorId);
    if (!p || !st) throw new ApiError("CONFLICT", "Roster evidence is not confirmed yet.", true);
    rosterEntries.push({ roster: r.roster as Receipt["rosters"][number]["roster"], policy: p.policy as Receipt["rosters"][number]["policy"], statement: st });
  }

  const linkIds = new Set<string>([d.authorLinkId]);
  if (ack) linkIds.add(ack.reviewerLinkId);
  if (grantRow) {
    linkIds.add(grantRow.sourceLinkId);
    linkIds.add(grantRow.recipientLinkId);
  }
  const links = await ctx.db.select().from(accountLinks).where(inArray(accountLinks.id, [...linkIds]));
  const accountLinkEvidence = [];
  for (const l of links) {
    const a = await anchored(ctx, l.statementId, l.anchorId);
    if (!a) throw new ApiError("CONFLICT", "Account link evidence is not confirmed yet.", true);
    accountLinkEvidence.push(a);
  }
  const snaps = await ctx.db.select().from(recipientSnapshots).where(eq(recipientSnapshots.versionId, v.id));
  const cards = snaps.length ? await ctx.db.select().from(keyCards).where(inArray(keyCards.id, snaps.map((x) => x.cardId))) : [];
  const receipt = {
    schema: "unveil-receipt/1",
    chainId: "qorechain-diana",
    origin: ctx.config.APP_ORIGIN,
    officeId: office.id,
    officeName: office.publicName,
    trustKind: office.trustKind,
    disclosureId: d.id,
    opaqueReference: d.opaqueReference,
    version: v.versionNo,
    parentVersionDigest: v.parentDigest,
    versionDigest: v.versionDigest,
    originalEnvelopeHash: v.envelopeHash,
    officeRoot,
    rosters: rosterEntries,
    accountLinks: accountLinkEvidence,
    submission,
    acknowledgement,
    grant,
    cards: cards.map((c) => ({ card: c.card as Receipt["cards"][number]["card"], kemRegisteredHeight: c.kemRegisteredHeight.toString(), observedHeight: c.observedHeight.toString() })),
    exportedAt: new Date().toISOString(),
    verifierVersion: "unveil-verifier/1",
  };
  return receiptSchema.parse(receipt);
}
