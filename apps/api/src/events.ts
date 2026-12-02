import { disclosures, events, outbox } from "@unveil/db";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@unveil/db";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export async function appendEvent(
  tx: Tx,
  e: {
    officeId: string;
    disclosureId: string;
    eventType: string;
    actorLinkId?: string | null;
    versionId?: string | null;
    statementId?: string | null;
    reasonCode?: string | null;
  },
): Promise<string> {
  const [d] = await tx
    .update(disclosures)
    .set({ eventSeq: sql`${disclosures.eventSeq} + 1`, updatedAt: new Date() })
    .where(eq(disclosures.id, e.disclosureId))
    .returning({ seq: disclosures.eventSeq });
  if (!d) throw new Error("DISCLOSURE_MISSING");
  const [row] = await tx
    .insert(events)
    .values({
      officeId: e.officeId,
      disclosureId: e.disclosureId,
      eventSeq: d.seq,
      eventType: e.eventType,
      actorLinkId: e.actorLinkId ?? null,
      versionId: e.versionId ?? null,
      statementId: e.statementId ?? null,
      reasonCode: e.reasonCode ?? null,
    })
    .returning({ id: events.id });
  const eventId = (row as { id: string }).id;
  await tx.insert(outbox).values({ eventId, type: e.eventType });
  return eventId;
}

export type { Tx };
