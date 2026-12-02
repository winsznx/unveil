import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { securityAudit } from "@unveil/db";
import Fastify, { type FastifyError } from "fastify";
import type { AppContext } from "./context.ts";
import { ApiError } from "./errors.ts";
import { accountRoutes } from "./routes/accounts.ts";
import { authRoutes } from "./routes/auth.ts";
import { disclosureRoutes } from "./routes/disclosures.ts";
import { officeRoutes } from "./routes/offices.ts";
import { reviewRoutes } from "./routes/review.ts";
import { systemRoutes } from "./routes/system.ts";

export async function buildServer(ctx: AppContext) {
  const app = Fastify({
    logger: {
      level: ctx.config.LOG_LEVEL,
      redact: { paths: ["req.headers.cookie", "req.headers['x-csrf-token']", "req.headers['x-upload-token']", "req.headers.authorization"], remove: true },
      serializers: { req: (r) => ({ method: r.method, url: r.url.replace(/\?.*$/, ""), requestId: r.id }) },
    },
    bodyLimit: 256 * 1024,
    trustProxy: ctx.config.TRUST_PROXY === "true",
    genReqId: () => randomUUID(),
  });
  await app.register(cookie, { secret: ctx.config.SESSION_SECRET });
  await app.register(rateLimit, { global: true, max: 240, timeWindow: "1 minute" });
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: ctx.config.MAX_ENVELOPE_BYTES + 1024 }, (_req, body, done) => done(null, body));

  const directUpload = /^\/api\/v1\/objects\/[0-9a-f-]{36}\/content$/;
  app.addHook("onRequest", async (req, reply) => {
    if (!directUpload.test(req.url) || req.headers.origin !== ctx.config.APP_ORIGIN) return;
    reply.header("access-control-allow-origin", ctx.config.APP_ORIGIN);
    reply.header("vary", "Origin");
    if (req.method === "OPTIONS") {
      reply
        .header("access-control-allow-methods", "PUT")
        .header("access-control-allow-headers", "content-type, x-upload-token")
        .header("access-control-max-age", "600")
        .status(204)
        .send();
    }
  });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("cache-control", "no-store");
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
  });

  app.setErrorHandler(async (err: FastifyError | ApiError, req, reply) => {
    if (err instanceof ApiError) {
      if (err.status === 403 || err.status === 404) {
        await ctx.db
          .insert(securityAudit)
          .values({ action: `${req.method} ${req.routeOptions.url ?? "unknown"}`, outcome: err.code, requestId: String(req.id) })
          .catch((auditErr: unknown) => req.log.warn({ auditErr }, "security audit write failed"));
      }
      reply.status(err.status);
      if (err.code === "RATE_LIMITED") reply.header("retry-after", "60");
      return { error: { code: err.code, message: err.message, retryable: err.retryable, requestId: req.id, fieldErrors: err.fieldErrors } };
    }
    const status = (err as FastifyError).statusCode ?? 500;
    if (status === 429) return reply.status(429).header("retry-after", "60").send({ error: { code: "RATE_LIMITED", message: "Too many requests. Try again shortly.", retryable: true, requestId: req.id } });
    if (status === 413) return reply.status(413).send({ error: { code: "TOO_LARGE", message: "Request is too large.", retryable: false, requestId: req.id } });
    if (status === 415) return reply.status(415).send({ error: { code: "UNSUPPORTED_MEDIA", message: "Unsupported content type.", retryable: false, requestId: req.id } });
    if (status >= 400 && status < 500) return reply.status(400).send({ error: { code: "BAD_REQUEST", message: "Request is invalid.", retryable: false, requestId: req.id } });
    req.log.error({ err: { message: err.message, name: err.name } }, "unhandled error");
    return reply.status(500).send({ error: { code: "INTERNAL", message: "Something went wrong.", retryable: true, requestId: req.id } });
  });

  await app.register(
    async (api) => {
      authRoutes(api, ctx);
      accountRoutes(api, ctx);
      officeRoutes(api, ctx);
      disclosureRoutes(api, ctx);
      reviewRoutes(api, ctx);
      systemRoutes(api, ctx);
    },
    { prefix: "/api/v1" },
  );
  return app;
}
