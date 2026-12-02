import { CreateBucketCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { loadConfig } from "./config.ts";
import { createContext } from "./context.ts";

const ctx = createContext(loadConfig());
try {
  await ctx.s3.send(new HeadBucketCommand({ Bucket: ctx.config.S3_BUCKET }));
  console.log(`bucket ${ctx.config.S3_BUCKET} exists`);
} catch {
  await ctx.s3.send(new CreateBucketCommand({ Bucket: ctx.config.S3_BUCKET }));
  console.log(`bucket ${ctx.config.S3_BUCKET} created (private)`);
}
await ctx.pool.end();
