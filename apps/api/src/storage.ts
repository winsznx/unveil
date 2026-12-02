import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import type { AppContext } from "./context.ts";

export async function putCiphertext(ctx: AppContext, key: string, bytes: Uint8Array): Promise<void> {
  await ctx.s3.send(
    new PutObjectCommand({
      Bucket: ctx.config.S3_BUCKET,
      Key: key,
      Body: bytes,
      ContentType: "application/octet-stream",
      IfNoneMatch: "*",
    }),
  );
}

export async function getCiphertext(ctx: AppContext, key: string): Promise<Uint8Array> {
  const res = await ctx.s3.send(new GetObjectCommand({ Bucket: ctx.config.S3_BUCKET, Key: key }));
  if (!res.Body) throw new Error("OBJECT_EMPTY");
  return res.Body.transformToByteArray();
}

export async function deleteCiphertext(ctx: AppContext, key: string): Promise<void> {
  await ctx.s3.send(new DeleteObjectCommand({ Bucket: ctx.config.S3_BUCKET, Key: key }));
}

export async function storageReady(ctx: AppContext): Promise<boolean> {
  try {
    await ctx.s3.send(new HeadBucketCommand({ Bucket: ctx.config.S3_BUCKET }));
    return true;
  } catch {
    return false;
  }
}
