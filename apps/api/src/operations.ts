import { chainAnchors, operations } from "@unveil/db";
import type { AnchoredAction } from "@unveil/shared";
import { and, eq } from "drizzle-orm";
import type { AppContext } from "./context.ts";
import { ApiError } from "./errors.ts";
import type { Tx } from "./events.ts";

export async function findIdempotent(ctx: AppContext, userId: string, type: (typeof operations.$inferSelect)["operationType"], key: string, requestHash: string) {
  const [op] = await ctx.db
    .select()
    .from(operations)
    .where(and(eq(operations.actorUserId, userId), eq(operations.operationType, type), eq(operations.idempotencyKey, key)));
  if (!op) return undefined;
  if (op.requestHash !== requestHash) throw new ApiError("CONFLICT", "This idempotency key was used for a different request.");
  return op;
}

export async function createOperation(
  tx: Tx,
  v: {
    userId: string;
    officeId: string | null;
    targetId: string | null;
    type: (typeof operations.$inferSelect)["operationType"];
    idempotencyKey: string;
    requestHash: string;
    statementId: string;
    reservationId?: string | null;
    objectId?: string | null;
    context: Record<string, unknown>;
    memo: string;
    signer: string;
    action: AnchoredAction;
  },
) {
  const [op] = await tx
    .insert(operations)
    .values({
      actorUserId: v.userId,
      officeId: v.officeId,
      targetId: v.targetId,
      operationType: v.type,
      idempotencyKey: v.idempotencyKey,
      requestHash: v.requestHash,
      state: "statement_signed",
      statementId: v.statementId,
      reservationId: v.reservationId ?? null,
      objectId: v.objectId ?? null,
      context: { ...v.context, expectedMemo: v.memo, expectedSigner: v.signer, anchorAction: v.action },
    })
    .returning();
  return op as typeof operations.$inferSelect;
}

export function publicOperation(op: typeof operations.$inferSelect, anchor?: typeof chainAnchors.$inferSelect) {
  const c = op.context as { expectedMemo: string; expectedSigner: string };
  return {
    id: op.id,
    type: op.operationType,
    state: op.state,
    targetId: op.targetId,
    expectedMemo: c.expectedMemo,
    expectedSigner: c.expectedSigner,
    txHash: anchor?.txHash ?? null,
    height: anchor?.height?.toString() ?? null,
    blockTime: anchor?.blockTime ?? null,
    corroborated: anchor?.corroborated ?? false,
    lastError: op.lastErrorCode,
    lastCheckedAt: anchor?.observedAt?.toISOString() ?? null,
    createdAt: op.createdAt.toISOString(),
  };
}
