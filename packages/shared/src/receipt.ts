import { z } from "zod";
import { chainId, hex32, isoMs, policySchema, qorAddress, recipientCardSchema, rosterSchema, uuid } from "./schemas.ts";
import { signedStatementSchema } from "./statements.ts";

export const txHash = z.string().regex(/^[0-9A-F]{64}$/, "expected uppercase transaction hash");

export const anchorEvidenceSchema = z.strictObject({
  txHash,
  height: z.string().regex(/^\d+$/),
  blockTime: z.string().max(40),
  signer: qorAddress,
  memo: z.string().max(256),
  observedVia: z.url().max(200),
});
export type AnchorEvidence = z.infer<typeof anchorEvidenceSchema>;

export const anchoredStatementSchema = z.strictObject({
  signed: signedStatementSchema,
  anchor: anchorEvidenceSchema,
});
export type AnchoredStatement = z.infer<typeof anchoredStatementSchema>;

export const cardEvidenceSchema = z.strictObject({
  card: recipientCardSchema,
  kemRegisteredHeight: z.string().regex(/^\d+$/),
  observedHeight: z.string().regex(/^\d+$/),
});

export const receiptSchema = z.strictObject({
  schema: z.literal("unveil-receipt/1"),
  chainId,
  origin: z.url().max(200),
  officeId: uuid,
  officeName: z.string().max(200),
  trustKind: z.enum(["demo", "self_attested"]),
  disclosureId: uuid,
  opaqueReference: z.string().max(40),
  version: z.number().int().min(1),
  parentVersionDigest: hex32.nullable(),
  versionDigest: hex32,
  originalEnvelopeHash: hex32,
  officeRoot: anchoredStatementSchema,
  rosters: z
    .array(z.strictObject({ roster: rosterSchema, policy: policySchema, statement: anchoredStatementSchema }))
    .min(1)
    .max(100),
  accountLinks: z.array(anchoredStatementSchema).min(1).max(40),
  submission: anchoredStatementSchema,
  acknowledgement: anchoredStatementSchema.nullable(),
  grant: anchoredStatementSchema.nullable(),
  cards: z.array(cardEvidenceSchema).max(40),
  exportedAt: isoMs,
  verifierVersion: z.literal("unveil-verifier/1"),
});
export type Receipt = z.infer<typeof receiptSchema>;

export const proofStatus = z.enum(["valid", "invalid", "indeterminate", "not_applicable", "not_checked"]);
export type ProofStatus = z.infer<typeof proofStatus>;
