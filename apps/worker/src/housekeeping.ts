import type { AppContext } from "@unveil/api/context";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";

type Log = (level: "info" | "warn" | "error", msg: string, extra?: Record<string, unknown>) => void;

/**
 * Expire reservations, then delete ciphertext whose retention ended. Staged
 * uploads referenced by a pending operation are never touched.
 */
export async function runHousekeeping(ctx: AppContext, log: Log): Promise<void> {
  const expired = await ctx.pool.query("UPDATE reservations SET state = 'expired' WHERE state = 'active' AND expires_at < now() AND id NOT IN (SELECT reservation_id FROM operations WHERE reservation_id IS NOT NULL AND state IN ('pending','broadcast_unknown','confirmed'))");
  const { rows } = await ctx.pool.query<{ id: string; storage_key: string }>(
    `SELECT id, storage_key FROM objects
      WHERE state IN ('staged','uploaded','deleting') AND delete_after IS NOT NULL AND delete_after < now()
        AND id NOT IN (SELECT object_id FROM operations WHERE object_id IS NOT NULL AND state IN ('statement_signed','pending','broadcast_unknown','confirmed'))
      LIMIT 100`,
  );
  for (const o of rows) {
    try {
      await ctx.s3.send(new DeleteObjectCommand({ Bucket: ctx.config.S3_BUCKET, Key: o.storage_key }));
      await ctx.pool.query("UPDATE objects SET state = 'deleted' WHERE id = $1", [o.id]);
    } catch (err) {
      log("warn", "object deletion deferred", { objectId: o.id, error: (err as Error).name });
    }
  }
  if ((expired.rowCount ?? 0) > 0 || rows.length > 0) log("info", "housekeeping", { reservationsExpired: expired.rowCount, objectsDeleted: rows.length });
}
