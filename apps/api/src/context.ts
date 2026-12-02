import { S3Client } from "@aws-sdk/client-s3";
import { createDb, type Db } from "@unveil/db";
import type { ChainEndpoints } from "@unveil/qorechain";
import type pg from "pg";
import type { Config } from "./config.ts";

export interface AppContext {
  config: Config;
  db: Db;
  pool: pg.Pool;
  s3: S3Client;
  chain: ChainEndpoints;
}

export function createContext(config: Config): AppContext {
  const { db, pool } = createDb(config.DATABASE_URL);
  const s3 = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: config.S3_FORCE_PATH_STYLE === "true",
    credentials: { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY },
  });
  return { config, db, pool, s3, chain: { rest: config.QORE_REST_URL, secondaryRest: config.QORE_SECONDARY_REST_URL } };
}
