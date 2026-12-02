import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { accountLinks, keyCards, memberships, sessions, users } from "@unveil/db";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AppContext } from "./context.ts";
import { ApiError } from "./errors.ts";

const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const IDLE_MS = 30 * 60 * 1000;

export const cookieName = (ctx: AppContext) => (ctx.config.secure ? "__Host-unveil_session" : "unveil_session");

export const keyedHash = (ctx: AppContext, value: string) =>
  createHmac("sha256", ctx.config.SESSION_SECRET).update(value).digest("hex");

function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function createSession(ctx: AppContext, reply: FastifyReply, userId: string, qorexAddress: string) {
  const token = randomBytes(32).toString("base64url");
  const csrf = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + MAX_AGE_MS);
  await ctx.db.insert(sessions).values({
    userId,
    qorexAddress,
    tokenHash: keyedHash(ctx, token),
    csrfHash: keyedHash(ctx, csrf),
    expiresAt,
  });
  reply.setCookie(cookieName(ctx), token, {
    httpOnly: true,
    secure: ctx.config.secure,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  return { csrfToken: csrf, expiresAt: expiresAt.toISOString() };
}

export interface ActiveLink {
  id: string;
  dedicatedAddress: string;
  qorexAddress: string;
  status: "pending" | "active" | "retired";
}

export interface SessionInfo {
  sessionId: string;
  userId: string;
  qorexAddress: string;
  link: ActiveLink | undefined;
  csrfHash: string;
  expiresAt: Date;
}

export async function readSession(ctx: AppContext, req: FastifyRequest): Promise<SessionInfo | undefined> {
  const token = req.cookies[cookieName(ctx)];
  if (!token) return undefined;
  const [row] = await ctx.db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, keyedHash(ctx, token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return undefined;
  if (Date.now() - row.lastSeenAt.getTime() > IDLE_MS) {
    await ctx.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, row.id));
    return undefined;
  }
  await ctx.db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.id));
  const [user] = await ctx.db.select().from(users).where(eq(users.id, row.userId)).limit(1);
  if (!user || user.disabledAt) return undefined;
  const links = await ctx.db
    .select()
    .from(accountLinks)
    .where(and(eq(accountLinks.userId, row.userId), eq(accountLinks.qorexAddress, row.qorexAddress)));
  const link = links.find((l) => l.status === "active") ?? links.find((l) => l.status === "pending");
  return {
    sessionId: row.id,
    userId: row.userId,
    qorexAddress: row.qorexAddress,
    link: link ? { id: link.id, dedicatedAddress: link.dedicatedAddress, qorexAddress: link.qorexAddress, status: link.status } : undefined,
    csrfHash: row.csrfHash,
    expiresAt: row.expiresAt,
  };
}

/** Every state-changing request needs a matching CSRF token and our exact Origin. */
export function assertCsrf(ctx: AppContext, req: FastifyRequest, session: SessionInfo): void {
  const origin = req.headers.origin;
  if (origin !== ctx.config.APP_ORIGIN) throw new ApiError("FORBIDDEN", "Request origin not allowed.");
  const token = req.headers["x-csrf-token"];
  if (typeof token !== "string" || !safeEqualHex(keyedHash(ctx, token), session.csrfHash)) {
    throw new ApiError("FORBIDDEN", "Missing or invalid CSRF token.");
  }
}

export async function requireSession(ctx: AppContext, req: FastifyRequest): Promise<SessionInfo> {
  const s = await readSession(ctx, req);
  if (!s) throw new ApiError("UNAUTHENTICATED", "Sign in again to continue.");
  if (req.method !== "GET" && req.method !== "HEAD") assertCsrf(ctx, req, s);
  return s;
}

export async function requireActiveLink(ctx: AppContext, req: FastifyRequest): Promise<SessionInfo & { link: ActiveLink }> {
  const s = await requireSession(ctx, req);
  if (!s.link || s.link.status !== "active") {
    throw new ApiError("FORBIDDEN", "Your encryption account is not ready. Finish account setup first.");
  }
  return s as SessionInfo & { link: ActiveLink };
}

export async function currentCard(ctx: AppContext, linkId: string) {
  const [card] = await ctx.db
    .select()
    .from(keyCards)
    .where(and(eq(keyCards.accountLinkId, linkId), eq(keyCards.status, "current")))
    .limit(1);
  return card;
}

export async function activeRoles(ctx: AppContext, officeId: string, linkId: string): Promise<Set<string>> {
  const rows = await ctx.db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.officeId, officeId), eq(memberships.accountLinkId, linkId), eq(memberships.status, "active")));
  return new Set(rows.map((r) => r.role));
}
