import { accessGrants, assignments, disclosures, memberships, recipientSnapshots, versions } from "@unveil/db";
import { and, eq } from "drizzle-orm";
import type { AppContext } from "./context.ts";
import { notFound } from "./errors.ts";
import type { SessionInfo } from "./session.ts";

export interface DisclosureAccess {
  disclosure: typeof disclosures.$inferSelect;
  isAuthor: boolean;
  roles: Set<string>;
  assigned: boolean;
  /** Metadata visibility per the authorization matrix; decryption is a separate, cryptographic control. */
  canSeeMetadata: boolean;
}

export async function disclosureAccess(ctx: AppContext, s: SessionInfo, disclosureId: string): Promise<DisclosureAccess> {
  const [d] = await ctx.db.select().from(disclosures).where(eq(disclosures.id, disclosureId));
  if (!d) throw notFound();
  const linkId = s.link?.status === "active" ? s.link.id : undefined;
  const isAuthor = d.authorUserId === s.userId;
  const roles = new Set<string>();
  let assigned = false;
  if (linkId) {
    const rows = await ctx.db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.officeId, d.officeId), eq(memberships.accountLinkId, linkId), eq(memberships.status, "active")));
    rows.forEach((r) => roles.add(r.role));
    const [a] = await ctx.db
      .select()
      .from(assignments)
      .where(and(eq(assignments.disclosureId, d.id), eq(assignments.reviewerLinkId, linkId), eq(assignments.state, "active")));
    assigned = !!a;
  }
  let grantee = false;
  if (linkId && !isAuthor && roles.size === 0) {
    const rows = await ctx.db
      .select({ id: accessGrants.id })
      .from(accessGrants)
      .innerJoin(versions, eq(versions.id, accessGrants.versionId))
      .where(and(eq(versions.disclosureId, d.id), eq(accessGrants.recipientLinkId, linkId), eq(accessGrants.state, "active")));
    grantee = rows.length > 0;
  }
  const canSeeMetadata = isAuthor || roles.has("admin") || roles.has("intake") || (roles.has("reviewer") && assigned) || roles.has("recovery") || grantee;
  if (!canSeeMetadata) throw notFound();
  return { disclosure: d, isAuthor, roles, assigned, canSeeMetadata };
}

export interface VersionKeyAccess {
  originalRecipient: boolean;
  grants: (typeof accessGrants.$inferSelect)[];
}

export async function versionKeyAccess(ctx: AppContext, versionId: string, linkId: string): Promise<VersionKeyAccess> {
  const [snap] = await ctx.db
    .select()
    .from(recipientSnapshots)
    .where(and(eq(recipientSnapshots.versionId, versionId), eq(recipientSnapshots.recipientLinkId, linkId)));
  const grants = await ctx.db
    .select()
    .from(accessGrants)
    .where(and(eq(accessGrants.versionId, versionId), eq(accessGrants.recipientLinkId, linkId), eq(accessGrants.state, "active")));
  return { originalRecipient: !!snap, grants };
}
