import type { AppContext } from "@unveil/api/context";

const OFFICE_STAFF = "SELECT DISTINCT al.user_id FROM memberships m JOIN account_links al ON al.id = m.account_link_id WHERE m.office_id = $1 AND m.status = 'active' AND m.role IN ('admin','intake')";
const AUTHOR = "SELECT author_user_id AS user_id FROM disclosures WHERE id = $2";

const AUDIENCE: Record<string, string> = {
  version_submitted: OFFICE_STAFF,
  revision_submitted: `${OFFICE_STAFF} UNION SELECT al.user_id FROM assignments a JOIN account_links al ON al.id = a.reviewer_link_id WHERE a.disclosure_id = $2 AND a.state = 'active'`,
  reviewer_assigned: "SELECT al.user_id FROM assignments a JOIN account_links al ON al.id = a.reviewer_link_id WHERE a.disclosure_id = $2 AND a.statement_id = $3",
  version_acknowledged: AUTHOR,
  historic_acknowledgement: AUTHOR,
  revision_requested: AUTHOR,
  comment_added: `${AUTHOR} UNION ${OFFICE_STAFF}`,
  access_granted: "SELECT al.user_id FROM access_grants g JOIN account_links al ON al.id = g.recipient_link_id WHERE g.statement_id = $3",
  access_revoked: AUTHOR,
  disclosure_closed: AUTHOR,
  disclosure_reopened: AUTHOR,
  disclosure_withdrawn: OFFICE_STAFF,
};

/** Outbox rows become in-app notifications. Payloads carry only opaque IDs and event types. */
export async function deliverNotifications(ctx: AppContext): Promise<number> {
  const client = await ctx.pool.connect();
  let count = 0;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string; event_id: string; type: string; office_id: string; disclosure_id: string; statement_id: string | null; actor_user: string | null }>(
      `SELECT o.id, o.event_id, o.type, e.office_id, e.disclosure_id, e.statement_id, al.user_id AS actor_user
         FROM outbox o JOIN events e ON e.id = o.event_id LEFT JOIN account_links al ON al.id = e.actor_link_id
        WHERE o.processed_at IS NULL ORDER BY o.created_at LIMIT 50 FOR UPDATE OF o SKIP LOCKED`,
    );
    for (const r of rows) {
      const audience = AUDIENCE[r.type];
      if (audience) {
        const users = await client.query<{ user_id: string }>(audience, [r.office_id, r.disclosure_id, r.statement_id].slice(0, audience.includes("$3") ? 3 : 2));
        for (const u of users.rows) {
          if (u.user_id === r.actor_user) continue;
          const res = await client.query(
            "INSERT INTO notifications (user_id, office_id, disclosure_id, event_id, type) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (event_id, user_id) DO NOTHING",
            [u.user_id, r.office_id, r.disclosure_id, r.event_id, r.type],
          );
          count += res.rowCount ?? 0;
        }
      }
      await client.query("UPDATE outbox SET processed_at = now() WHERE id = $1", [r.id]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return count;
}
