import { createHash } from "node:crypto";
import { accessGrants, accountLinks, chainAnchors, invitations, keyCards, memberships, officePolicies, offices, rosters, statements } from "@unveil/db";
import {
  DOMAINS,
  Hjson,
  policySchema,
  rosterSchema,
  signedStatementSchema,
  uuid,
  type Policy,
  type Roster,
} from "@unveil/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.ts";
import { ApiError, forbidden, notFound } from "../errors.ts";
import { parseBody } from "../http.ts";
import { createOperation, findIdempotent, publicOperation } from "../operations.ts";
import { activeRoles, requireActiveLink, requireSession } from "../session.ts";
import { acceptStatement, expectedMemo, storeStatement } from "../signed.ts";

const requestHash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

export async function currentRoster(ctx: AppContext, officeId: string) {
  const [office] = await ctx.db.select().from(offices).where(eq(offices.id, officeId));
  if (!office?.currentRosterId) return undefined;
  const [r] = await ctx.db.select().from(rosters).where(eq(rosters.id, office.currentRosterId));
  if (!r) return undefined;
  const [p] = await ctx.db.select().from(officePolicies).where(eq(officePolicies.id, r.policyId));
  return { office, roster: r, rosterJson: r.roster as Roster, policy: p as typeof officePolicies.$inferSelect, policyJson: p?.policy as Policy };
}

/** Each roster member must be a live link with a current, verified card whose digest the roster names. */
async function assertRosterMembers(ctx: AppContext, roster: Roster) {
  const ids = roster.members.map((m) => m.linkId);
  if (new Set(ids).size !== ids.length) throw new ApiError("VALIDATION", "A member appears twice in the roster.");
  const links = await ctx.db.select().from(accountLinks).where(inArray(accountLinks.id, ids));
  const cards = await ctx.db.select().from(keyCards).where(and(inArray(keyCards.accountLinkId, ids), eq(keyCards.status, "current")));
  for (const m of roster.members) {
    const link = links.find((l) => l.id === m.linkId);
    if (!link || link.status !== "active" || link.dedicatedAddress !== m.address || link.qorexAddress !== m.qorexAddress) {
      throw new ApiError("VALIDATION", `Member ${m.address} does not have an active linked account.`);
    }
    const card = cards.find((c) => c.accountLinkId === m.linkId);
    if (!card || card.cardDigest !== m.cardDigest) throw new ApiError("RECIPIENT_INVALID", `Member ${m.address} has no current recipient card matching the roster.`);
  }
  if (!roster.members.some((m) => m.roles.includes("admin"))) throw new ApiError("VALIDATION", "At least one active administrator is required.");
  const sorted = [...roster.members].sort((a, b) => (a.address < b.address ? -1 : 1));
  if (sorted.some((m, i) => m.address !== roster.members[i]?.address)) throw new ApiError("VALIDATION", "Roster members must be sorted by address.");
}

export function officeRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post("/offices", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const body = parseBody(
      z.strictObject({
        officeId: uuid,
        slug: z.string().regex(/^[a-z0-9-]{3,48}$/),
        publicName: z.string().min(3).max(200),
        publicContactUrl: z.url({ protocol: /^https$/ }).max(300),
        policy: policySchema,
        roster: rosterSchema,
        rootSigned: signedStatementSchema,
        rosterSigned: signedStatementSchema,
        idempotencyKey: uuid,
      }),
      req.body,
    );
    const prior = await findIdempotent(ctx, s.userId, "office-root", body.idempotencyKey, requestHash(body));
    if (prior) return { rootOperation: publicOperation(prior) };
    const actor = s.link.dedicatedAddress;
    const root = await acceptStatement(ctx, body.rootSigned, "office-root", [actor]);
    const rosterSt = await acceptStatement(ctx, body.rosterSigned, "roster", [actor]);
    const policyDigest = Hjson(DOMAINS.policy, body.policy);
    const rosterDigest = Hjson(DOMAINS.roster, body.roster);
    const rb = root.statement.body;
    const sb = rosterSt.statement.body;
    if (
      rb.officeId !== body.officeId ||
      rb.rootAddress !== actor ||
      rb.rootLinkId !== s.link.id ||
      root.statement.accountLinkId !== s.link.id ||
      rb.publicNameDigest !== Hjson(DOMAINS.officeName, { publicName: body.publicName, publicContactUrl: body.publicContactUrl }) ||
      rb.policyDigest !== policyDigest ||
      rb.trustKind !== "demo"
    ) {
      throw new ApiError("VALIDATION", "Office root statement does not match the office details.");
    }
    if (body.policy.officeId !== body.officeId || body.policy.sequence !== 1 || body.policy.previousPolicyDigest !== null) {
      throw new ApiError("VALIDATION", "Initial policy must be sequence 1 for this office.");
    }
    if (body.roster.officeId !== body.officeId || body.roster.sequence !== 1 || body.roster.previousRosterDigest !== null || body.roster.policyDigest !== policyDigest) {
      throw new ApiError("VALIDATION", "Initial roster must be sequence 1 and bind the initial policy.");
    }
    if (sb.officeId !== body.officeId || sb.sequence !== 1 || sb.rosterDigest !== rosterDigest || sb.policyDigest !== policyDigest || sb.previousRosterDigest !== null) {
      throw new ApiError("VALIDATION", "Roster statement does not match the roster.");
    }
    const self = body.roster.members.find((m) => m.linkId === s.link.id);
    if (!self?.roles.includes("admin")) throw new ApiError("VALIDATION", "The founding administrator must be in the roster.");
    await assertRosterMembers(ctx, body.roster);
    const [slugTaken] = await ctx.db.select({ id: offices.id }).from(offices).where(eq(offices.slug, body.slug));
    if (slugTaken) throw new ApiError("CONFLICT", "That office address is already in use.");

    const result = await ctx.db.transaction(async (tx) => {
      const rootStatementId = await storeStatement(ctx, tx, root);
      const rosterStatementId = await storeStatement(ctx, tx, rosterSt);
      await tx.insert(offices).values({
        id: body.officeId,
        slug: body.slug,
        publicName: body.publicName,
        publicContactUrl: body.publicContactUrl,
        trustKind: "demo",
        rootLinkId: s.link.id,
        rootStatementId,
        active: false,
      });
      const rootOp = await createOperation(tx, {
        userId: s.userId,
        officeId: body.officeId,
        targetId: body.officeId,
        type: "office-root",
        idempotencyKey: body.idempotencyKey,
        requestHash: requestHash(body),
        statementId: rootStatementId,
        context: { officeId: body.officeId },
        memo: expectedMemo("office-root", root),
        signer: actor,
        action: "office-root",
      });
      const rosterOp = await createOperation(tx, {
        userId: s.userId,
        officeId: body.officeId,
        targetId: body.officeId,
        type: "roster",
        idempotencyKey: crypto.randomUUID(),
        requestHash: requestHash(body.roster),
        statementId: rosterStatementId,
        context: { officeId: body.officeId, sequence: 1, roster: body.roster, policy: body.policy, rosterDigest, policyDigest, previousRosterId: null },
        memo: expectedMemo("roster", rosterSt),
        signer: actor,
        action: "roster",
      });
      return { rootOp, rosterOp };
    });
    reply.status(201);
    return { rootOperation: publicOperation(result.rootOp), rosterOperation: publicOperation(result.rosterOp) };
  });

  app.post<{ Params: { id: string } }>("/offices/:id/rosters", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const body = parseBody(z.strictObject({ roster: rosterSchema, policy: policySchema, signed: signedStatementSchema, idempotencyKey: uuid }), req.body);
    const prior = await findIdempotent(ctx, s.userId, "roster", body.idempotencyKey, requestHash(body));
    if (prior) return publicOperation(prior);
    const cur = await currentRoster(ctx, req.params.id);
    if (!cur) throw notFound();
    const roles = await activeRoles(ctx, req.params.id, s.link.id);
    if (!roles.has("admin")) throw forbidden("Changes require an administrator signature.");
    const accepted = await acceptStatement(ctx, body.signed, "roster", [s.link.dedicatedAddress]);
    const policyDigest = Hjson(DOMAINS.policy, body.policy);
    const rosterDigest = Hjson(DOMAINS.roster, body.roster);
    const b = accepted.statement.body;
    if (body.roster.officeId !== req.params.id || body.roster.sequence !== cur.roster.sequence + 1 || body.roster.previousRosterDigest !== cur.roster.rosterDigest) {
      throw new ApiError("STALE", "The roster changed. Refresh and sign again.");
    }
    if (body.roster.policyDigest !== policyDigest || b.rosterDigest !== rosterDigest || b.policyDigest !== policyDigest || b.sequence !== body.roster.sequence || b.previousRosterDigest !== cur.roster.rosterDigest || b.officeId !== req.params.id) {
      throw new ApiError("VALIDATION", "Roster statement does not match the roster and policy.");
    }
    if (body.policy.officeId !== req.params.id) throw new ApiError("VALIDATION", "Policy belongs to another office.");
    if (policyDigest !== cur.policy.policyDigest) {
      if (body.policy.sequence !== cur.policyJson.sequence + 1 || body.policy.previousPolicyDigest !== cur.policy.policyDigest) {
        throw new ApiError("STALE", "The policy changed. Refresh and sign again.");
      }
    }
    await assertRosterMembers(ctx, body.roster);
    const removed = cur.rosterJson.members.filter((m) => !body.roster.members.some((n) => n.linkId === m.linkId));
    const op = await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      if (removed.length > 0) {
        await tx
          .update(accessGrants)
          .set({ state: "revoked", revokedAt: new Date() })
          .where(and(eq(accessGrants.officeId, req.params.id), inArray(accessGrants.recipientLinkId, removed.map((m) => m.linkId)), eq(accessGrants.state, "active")));
      }
      for (const m of removed) {
        await tx
          .update(memberships)
          .set({ status: "revoked", revokedRosterId: cur.roster.id })
          .where(and(eq(memberships.officeId, req.params.id), eq(memberships.accountLinkId, m.linkId), eq(memberships.status, "active")));
      }
      return createOperation(tx, {
        userId: s.userId,
        officeId: req.params.id,
        targetId: req.params.id,
        type: "roster",
        idempotencyKey: body.idempotencyKey,
        requestHash: requestHash(body),
        statementId,
        context: {
          officeId: req.params.id,
          sequence: body.roster.sequence,
          roster: body.roster,
          policy: body.policy,
          rosterDigest,
          policyDigest,
          previousRosterId: cur.roster.id,
        },
        memo: expectedMemo("roster", accepted),
        signer: s.link.dedicatedAddress,
        action: "roster",
      });
    });
    reply.status(201);
    return { ...publicOperation(op), suspendedImmediately: removed.map((m) => m.address) };
  });

  app.get("/offices", async () => {
    const rows = await ctx.db.select().from(offices).where(eq(offices.active, true)).orderBy(asc(offices.publicName));
    const out = [];
    for (const o of rows) {
      const cur = await currentRoster(ctx, o.id);
      const intakeRoles = new Set(cur?.policyJson.intakeRoles ?? []);
      const ready = cur?.rosterJson.members.some((m) => m.roles.some((r) => intakeRoles.has(r as never))) ?? false;
      out.push({
        id: o.id,
        slug: o.slug,
        publicName: o.publicName,
        publicContactUrl: o.publicContactUrl,
        trustKind: o.trustKind,
        rosterDigest: cur?.roster.rosterDigest ?? null,
        rosterSequence: cur?.roster.sequence ?? null,
        policyDigest: cur?.policy.policyDigest ?? null,
        acceptingDisclosures: cur?.policyJson.acceptingDisclosures ?? false,
        ready,
      });
    }
    return { items: out, nextCursor: null };
  });

  app.get<{ Params: { id: string } }>("/offices/:id", async (req) => {
    if (!uuid.safeParse(req.params.id).success) throw notFound();
    const [o] = await ctx.db.select().from(offices).where(eq(offices.id, req.params.id));
    if (!o) throw notFound();
    const cur = await currentRoster(ctx, o.id);
    const [rootStatement] = await ctx.db.select().from(statements).where(eq(statements.id, o.rootStatementId));
    const [rootAnchor] = o.rootAnchorId ? await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, o.rootAnchorId)) : [];
    const [rosterAnchor] = cur ? await ctx.db.select().from(chainAnchors).where(eq(chainAnchors.id, cur.roster.anchorId)) : [];
    const [rootLink] = await ctx.db.select().from(accountLinks).where(eq(accountLinks.id, o.rootLinkId));
    return {
      id: o.id,
      slug: o.slug,
      publicName: o.publicName,
      publicContactUrl: o.publicContactUrl,
      trustKind: o.trustKind,
      active: o.active,
      rootAddress: rootLink?.dedicatedAddress ?? null,
      rootStatement: rootStatement ? { payload: rootStatement.payload, signatures: rootStatement.signatures } : null,
      rootAnchor: rootAnchor ? { txHash: rootAnchor.txHash, height: rootAnchor.height?.toString() ?? null, status: rootAnchor.status } : null,
      policy: cur?.policyJson ?? null,
      policyDigest: cur?.policy.policyDigest ?? null,
      roster: cur?.rosterJson ?? null,
      rosterDigest: cur?.roster.rosterDigest ?? null,
      rosterAnchor: rosterAnchor ? { txHash: rosterAnchor.txHash, height: rosterAnchor.height?.toString() ?? null } : null,
    };
  });

  app.get<{ Params: { id: string } }>("/offices/:id/recipients", async (req) => {
    await requireSession(ctx, req);
    const cur = await currentRoster(ctx, req.params.id);
    if (!cur) throw notFound();
    const eligible = new Set<string>([...cur.policyJson.intakeRoles]);
    const members = cur.rosterJson.members.filter(
      (m) => m.roles.some((r) => eligible.has(r)) || cur.policyJson.recoveryLinkIds.includes(m.linkId),
    );
    const cards = members.length
      ? await ctx.db.select().from(keyCards).where(and(inArray(keyCards.accountLinkId, members.map((m) => m.linkId)), eq(keyCards.status, "current")))
      : [];
    return {
      officeId: cur.office.id,
      rosterDigest: cur.roster.rosterDigest,
      rosterSequence: cur.roster.sequence,
      policyDigest: cur.policy.policyDigest,
      policy: cur.policyJson,
      recipients: members.map((m) => {
        const card = cards.find((c) => c.accountLinkId === m.linkId && c.cardDigest === m.cardDigest);
        return {
          linkId: m.linkId,
          address: m.address,
          roles: m.roles,
          displayName: m.displayName,
          recovery: cur.policyJson.recoveryLinkIds.includes(m.linkId),
          cardId: card?.id ?? null,
          card: card?.card ?? null,
          cardDigest: m.cardDigest,
        };
      }),
    };
  });

  app.get<{ Params: { id: string } }>("/offices/:id/members", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const roles = await activeRoles(ctx, req.params.id, s.link.id);
    if (roles.size === 0) throw notFound();
    const cur = await currentRoster(ctx, req.params.id);
    if (!cur) throw notFound();
    const history = await ctx.db
      .select({ id: rosters.id, sequence: rosters.sequence, rosterDigest: rosters.rosterDigest, status: rosters.status, createdAt: rosters.createdAt, txHash: chainAnchors.txHash })
      .from(rosters)
      .innerJoin(chainAnchors, eq(chainAnchors.id, rosters.anchorId))
      .where(eq(rosters.officeId, req.params.id))
      .orderBy(desc(rosters.sequence));
    const revoked = await ctx.db
      .select({ linkId: memberships.accountLinkId, role: memberships.role, address: accountLinks.dedicatedAddress })
      .from(memberships)
      .innerJoin(accountLinks, eq(accountLinks.id, memberships.accountLinkId))
      .where(and(eq(memberships.officeId, req.params.id), eq(memberships.status, "revoked")));
    return { myRoles: [...roles], roster: cur.rosterJson, rosterDigest: cur.roster.rosterDigest, policy: cur.policyJson, policyDigest: cur.policy.policyDigest, history, revoked };
  });

  app.get("/me/offices", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const rows = await ctx.db
      .select({ officeId: memberships.officeId, role: memberships.role, publicName: offices.publicName, slug: offices.slug, active: offices.active, trustKind: offices.trustKind })
      .from(memberships)
      .innerJoin(offices, eq(offices.id, memberships.officeId))
      .where(and(eq(memberships.accountLinkId, s.link.id), eq(memberships.status, "active")));
    const byOffice = new Map<string, { officeId: string; publicName: string; slug: string; active: boolean; trustKind: string; roles: string[] }>();
    for (const r of rows) {
      const e = byOffice.get(r.officeId) ?? { officeId: r.officeId, publicName: r.publicName, slug: r.slug, active: r.active, trustKind: r.trustKind, roles: [] };
      e.roles.push(r.role);
      byOffice.set(r.officeId, e);
    }
    const pendingOffices = await ctx.db.select().from(offices).where(and(eq(offices.rootLinkId, s.link.id), eq(offices.active, false)));
    return { items: [...byOffice.values()], pendingSetup: pendingOffices.map((o) => ({ officeId: o.id, publicName: o.publicName })) };
  });

  app.post<{ Params: { id: string } }>("/offices/:id/invitations", async (req, reply) => {
    const s = await requireActiveLink(ctx, req);
    const roles = await activeRoles(ctx, req.params.id, s.link.id);
    if (!roles.has("admin")) throw forbidden("Only administrators can invite members.");
    const body = parseBody(z.strictObject({ signed: signedStatementSchema }), req.body);
    const accepted = await acceptStatement(ctx, body.signed, "invite", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const cur = await currentRoster(ctx, req.params.id);
    if (b.officeId !== req.params.id || b.rosterDigest !== cur?.roster.rosterDigest) throw new ApiError("STALE", "Roster changed. Refresh and sign again.");
    await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      await tx.insert(invitations).values({
        id: b.inviteId,
        officeId: req.params.id,
        invitedQorexAddress: b.invitedQorexAddress,
        role: b.role,
        inviteStatementId: statementId,
        state: "invited",
        expiresAt: new Date(accepted.statement.expiresAt),
      });
    });
    reply.status(201);
    return { id: b.inviteId, state: "invited" };
  });

  app.get<{ Params: { id: string } }>("/offices/:id/invitations", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const roles = await activeRoles(ctx, req.params.id, s.link.id);
    if (!roles.has("admin")) throw notFound();
    const rows = await ctx.db
      .select({ inv: invitations, link: accountLinks })
      .from(invitations)
      .leftJoin(accountLinks, eq(accountLinks.id, invitations.acceptedLinkId))
      .where(eq(invitations.officeId, req.params.id))
      .orderBy(desc(invitations.createdAt));
    const cardRows = await ctx.db.select().from(keyCards).where(eq(keyCards.status, "current"));
    return {
      items: rows.map(({ inv, link }) => ({
        id: inv.id,
        invitedQorexAddress: inv.invitedQorexAddress,
        role: inv.role,
        state: inv.state === "invited" && inv.expiresAt < new Date() ? "expired" : inv.state,
        expiresAt: inv.expiresAt,
        accepted: link
          ? { linkId: link.id, address: link.dedicatedAddress, qorexAddress: link.qorexAddress, cardDigest: cardRows.find((c) => c.accountLinkId === link.id)?.cardDigest ?? null }
          : null,
      })),
    };
  });

  app.get("/me/invitations", async (req) => {
    const s = await requireSession(ctx, req);
    const rows = await ctx.db
      .select({ inv: invitations, officeName: offices.publicName })
      .from(invitations)
      .innerJoin(offices, eq(offices.id, invitations.officeId))
      .where(and(eq(invitations.invitedQorexAddress, s.qorexAddress), eq(invitations.state, "invited")));
    return { items: rows.filter((r) => r.inv.expiresAt > new Date()).map((r) => ({ id: r.inv.id, officeId: r.inv.officeId, officeName: r.officeName, role: r.inv.role, expiresAt: r.inv.expiresAt })) };
  });

  app.post<{ Params: { id: string } }>("/invitations/:id/accept", async (req) => {
    const s = await requireActiveLink(ctx, req);
    const [inv] = await ctx.db.select().from(invitations).where(eq(invitations.id, req.params.id));
    if (!inv || inv.invitedQorexAddress !== s.qorexAddress) throw notFound();
    if (inv.state !== "invited" || inv.expiresAt < new Date()) throw new ApiError("CONFLICT", "This invitation is no longer open.");
    const body = parseBody(z.strictObject({ signed: signedStatementSchema }), req.body);
    const accepted = await acceptStatement(ctx, body.signed, "accept", [s.link.dedicatedAddress]);
    const b = accepted.statement.body;
    const [card] = await ctx.db.select().from(keyCards).where(and(eq(keyCards.accountLinkId, s.link.id), eq(keyCards.status, "current")));
    if (b.inviteId !== inv.id || b.officeId !== inv.officeId || b.role !== inv.role || b.linkId !== s.link.id || b.cardDigest !== card?.cardDigest) {
      throw new ApiError("VALIDATION", "Acceptance does not match the invitation or your current recipient card.");
    }
    await ctx.db.transaction(async (tx) => {
      const statementId = await storeStatement(ctx, tx, accepted);
      await tx.update(invitations).set({ state: "accepted_pending_roster", acceptanceStatementId: statementId, acceptedLinkId: s.link.id }).where(eq(invitations.id, inv.id));
    });
    return { id: inv.id, state: "accepted_pending_roster" };
  });
}
