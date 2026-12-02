import { CHAIN_ID, DEFAULT_REST, DEFAULT_SECONDARY_REST, LIMITS } from "@unveil/shared";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().default(4000),
  APP_ORIGIN: z.url(),
  DATABASE_URL: z.string().min(1),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().min(3),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("true"),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  CHAIN_ID: z.literal(CHAIN_ID),
  QORE_REST_URL: z.url().default(DEFAULT_REST),
  QORE_SECONDARY_REST_URL: z.url().default(DEFAULT_SECONDARY_REST),
  MAX_ENVELOPE_BYTES: z.coerce.number().int().max(LIMITS.maxEnvelopeBytes).default(LIMITS.maxEnvelopeBytes),
  DEMO_MODE: z.enum(["true", "false"]).default("true"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug"]).default("info"),
  RETENTION_DRAFT_DAYS: z.coerce.number().int().min(1).default(30),
  RETENTION_DEMO_DAYS: z.coerce.number().int().min(1).default(90),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
});

export type Config = z.infer<typeof schema> & { secure: boolean };

const ALLOWED_CHAIN_HOSTS = new Set(["api-testnet.qore.host", "api-testnet-2.qore.host"]);

/** Fails closed: a missing secret, wrong chain or non-HTTPS production origin stops startup. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`invalid configuration: ${fields}`);
  }
  const c = parsed.data;
  const origin = new URL(c.APP_ORIGIN);
  if (c.NODE_ENV === "production" && origin.protocol !== "https:") throw new Error("APP_ORIGIN must be HTTPS in production");
  for (const u of [c.QORE_REST_URL, c.QORE_SECONDARY_REST_URL]) {
    if (!ALLOWED_CHAIN_HOSTS.has(new URL(u).host)) throw new Error(`chain endpoint ${u} is not allowlisted`);
  }
  return { ...c, APP_ORIGIN: origin.origin, secure: origin.protocol === "https:" };
}
