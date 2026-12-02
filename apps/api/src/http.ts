import type { z } from "zod";
import { ApiError } from "./errors.ts";

export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body);
  if (!r.success) {
    throw new ApiError(
      "BAD_REQUEST",
      "Request is invalid.",
      false,
      r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  return r.data;
}

export function page<T extends { createdAt: Date; id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  const nextCursor = rows.length > limit && last ? Buffer.from(`${last.createdAt.toISOString()}|${last.id}`).toString("base64url") : null;
  return { items, nextCursor };
}

export function decodeCursor(cursor: string | undefined): { createdAt: Date; id: string } | undefined {
  if (!cursor) return undefined;
  const [ts, id] = Buffer.from(cursor, "base64url").toString().split("|");
  if (!ts || !id || Number.isNaN(Date.parse(ts))) throw new ApiError("BAD_REQUEST", "Invalid cursor.");
  return { createdAt: new Date(ts), id };
}
