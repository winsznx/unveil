import { operations, sessions, users } from "@unveil/db";
import { latestBlock } from "@unveil/qorechain";
import { qorAddress } from "@unveil/shared";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../context.ts";
import { ApiError, notFound } from "../errors.ts";
import { parseBody } from "../http.ts";
import { requireSession } from "../session.ts";
import { storageReady } from "../storage.ts";

const CHAIN_PATHS = {
  account: (a: string) => `/qorechain/pqc/v1/account/${a}`,
  kem: (a: string) => `/qorechain/pqc/v1/kem/${a}`,
  tx: (h: string) => `/cosmos/tx/v1beta1/txs/${h}`,
} as const;

export function systemRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get("/health/live", async () => ({ status: "ok" }));

  app.get("/health/ready", async (req, reply) => {
    const [db, storage, chain, worker] = await Promise.all([
      ctx.pool.query("select 1").then(() => true, () => false),
      storageReady(ctx),
      latestBlock(ctx.chain.rest).then((b) => ({ ok: b.chainId === "qorechain-diana", height: b.height.toString(), time: b.time }), () => ({ ok: false, height: null, time: null })),
      ctx.pool
        .query<{ at: Date }>("select max(updated_at) as at from operations where state in ('finalized','failed','orphaned')")
        .then((r) => r.rows[0]?.at ?? null, () => null),
    ]);
    const ready = db && storage;
    reply.status(ready ? 200 : 503).header("cache-control", "no-store");
    return {
      status: ready ? (chain.ok ? "ready" : "degraded") : "unavailable",
      database: db ? "up" : "down",
      storage: storage ? "up" : "down",
      chain: chain.ok ? { status: "up", chainId: "qorechain-diana", height: chain.height, blockTime: chain.time } : { status: "unknown" },
      worker: { lastFinalizedAt: worker },
      checkedAt: new Date().toISOString(),
    };
  });

  app.get("/status", async () => {
    const pending = await ctx.db.select({ n: sql<number>`count(*)::int` }).from(operations).where(eq(operations.state, "pending"));
    return { pendingChainOperations: pending[0]?.n ?? 0, checkedAt: new Date().toISOString() };
  });

  app.get<{ Params: { kind: string; value: string } }>("/chain/:kind/:value", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req, reply) => {
    const kind = req.params.kind as keyof typeof CHAIN_PATHS;
    if (!(kind in CHAIN_PATHS)) throw notFound();
    const value = req.params.value;
    const ok = kind === "tx" ? /^[0-9A-F]{64}$/.test(value) : qorAddress.safeParse(value).success;
    if (!ok) throw new ApiError("BAD_REQUEST", "Invalid chain lookup.");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10_000);
    try {
      const res = await fetch(`${ctx.chain.rest}${CHAIN_PATHS[kind](value)}`, { signal: ctl.signal });
      const text = await res.text();
      if (text.length > 512 * 1024) throw new ApiError("CHAIN_UNAVAILABLE", "Upstream response too large.");
      reply.status(res.status).header("content-type", "application/json").header("x-observed-via", ctx.chain.rest);
      return text;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError("CHAIN_UNAVAILABLE", "Diana is unreachable.", true);
    } finally {
      clearTimeout(t);
    }
  });

  app.patch("/me", async (req) => {
    const s = await requireSession(ctx, req);
    const body = parseBody(z.strictObject({ displayName: z.string().trim().max(120).nullable() }), req.body);
    await ctx.db.update(users).set({ displayName: body.displayName || null }).where(eq(users.id, s.userId));
    return { displayName: body.displayName || null };
  });

  app.get("/me", async (req) => {
    const s = await requireSession(ctx, req);
    const [u] = await ctx.db.select().from(users).where(eq(users.id, s.userId));
    const active = await ctx.db
      .select({ n: sql<number>`count(*)::int` })
      .from(sessions)
      .where(and(eq(sessions.userId, s.userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));
    return { qorexAddress: s.qorexAddress, displayName: u?.displayName ?? null, link: s.link ?? null, activeSessions: active[0]?.n ?? 0, createdAt: u?.createdAt };
  });
}
