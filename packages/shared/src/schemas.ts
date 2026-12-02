import { bech32 } from "@scure/base";
import { z } from "zod";
import { CHAIN_ID, LIMITS } from "./constants.ts";

export const hex32 = z.string().regex(/^[0-9a-f]{64}$/, "expected 32-byte lowercase hex");
export const uuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, "expected lowercase UUID v4");
export const b64u32 = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "expected 32 bytes base64url");
export const isoMs = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, "expected ISO 8601 UTC with milliseconds")
  .refine((s) => !Number.isNaN(Date.parse(s)), "invalid timestamp");

export function isQorAddress(s: string): boolean {
  try {
    const decoded = bech32.decode(s as `${string}1${string}`);
    return decoded.prefix === "qor" && bech32.fromWords(decoded.words).length === 20 && s === s.toLowerCase();
  } catch {
    return false;
  }
}
export const qorAddress = z.string().refine(isQorAddress, "expected a qor1 account address");
export const chainId = z.literal(CHAIN_ID);

export const nowIso = (): string => new Date().toISOString();

/** QoreSign message-signing-v1 signature, exactly as QoreX and QoreSign produce it. */
export const messageSignatureSchema = z.strictObject({
  signatureType: z.enum(["ml-dsa-87-hybrid", "secp256k1"]),
  classical: z.strictObject({
    keyType: z.enum(["secp256k1", "eth_secp256k1"]),
    publicKey: z.string().max(100),
    signature: z.string().max(100),
  }),
  pq: z
    .strictObject({
      algorithmId: z.number().int(),
      signature: z.string().max(8000),
    })
    .optional(),
});
export type MessageSignatureJson = z.infer<typeof messageSignatureSchema>;

export const recipientCardSchema = z.strictObject({
  version: z.literal(1),
  chainId,
  address: qorAddress,
  mlkemKeySha3: hex32,
  x25519PublicKey: z.string().regex(/^[0-9a-f]{64}$/),
  issuedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
  signature: messageSignatureSchema,
});
export type RecipientCardJson = z.infer<typeof recipientCardSchema>;

const text = (min: number, max: number) => z.string().min(min).max(max);
const optionalText = (max: number) => z.string().max(max);

export const contributorSchema = z.strictObject({
  id: uuid,
  name: text(1, 150),
  affiliation: optionalText(200),
  contribution: optionalText(2000),
  email: z.union([z.literal(""), z.email().max(254)]),
  accountAddress: z.union([z.literal(""), qorAddress]),
});

export const fundingSchema = z.strictObject({
  id: uuid,
  organisation: text(1, 200),
  project: optionalText(200),
  grantId: optionalText(100),
  obligations: optionalText(2000),
});

export const publicDisclosureSchema = z.strictObject({
  id: uuid,
  date: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, "use YYYY-MM or YYYY-MM-DD"),
  kind: z.enum(["publication", "thesis", "conference", "demo", "other"]),
  venue: text(1, 300),
  notes: optionalText(2000),
});

export const disclosureFormSchema = z.strictObject({
  title: text(5, 200),
  summary: text(20, 2000),
  details: text(20, 20000),
  stage: z.enum(["idea", "prototype", "validated", "other"]),
  applications: optionalText(10000),
  priorArt: optionalText(10000),
  references: z.array(z.url({ protocol: /^https$/ }).max(2000)).max(20),
  contributors: z.array(contributorSchema).min(1).max(20),
  fundingStatus: z.enum(["none", "unknown", "present"]),
  funding: z.array(fundingSchema).max(20),
  publicDisclosureStatus: z.enum(["none", "planned", "already_disclosed", "unknown"]),
  publicDisclosures: z.array(publicDisclosureSchema).max(20),
  relatedMaterial: optionalText(5000),
  otherFields: z.record(z.string().max(64), z.union([z.string().max(10000), z.boolean()])),
  consent: z.strictObject({
    recipientsReviewed: z.literal(true),
    policyRead: z.literal(true),
    authorityToShare: z.literal(true),
  }),
});
export type DisclosureForm = z.infer<typeof disclosureFormSchema>;

export const manifestFileSchema = z.strictObject({
  id: uuid,
  name: text(1, LIMITS.maxFileNameLength),
  mime: z.string().max(120),
  size: z.number().int().min(0).max(LIMITS.maxFileBytes),
  sha3: hex32,
});
export type ManifestFile = z.infer<typeof manifestFileSchema>;

export const manifestSchema = z.strictObject({
  schema: z.literal("unveil-manifest/1"),
  chainId,
  officeId: uuid,
  disclosureId: uuid,
  version: z.number().int().min(1).max(10000),
  parentVersionDigest: hex32.nullable(),
  createdAt: isoMs,
  authorLinkId: uuid,
  policyDigest: hex32,
  rosterDigest: hex32,
  commitSalt: b64u32,
  form: disclosureFormSchema,
  files: z.array(manifestFileSchema).max(LIMITS.maxFiles),
});
export type Manifest = z.infer<typeof manifestSchema>;

export const policyQuestionSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  label: text(1, 200),
  help: optionalText(500),
  type: z.enum(["text", "textarea", "date", "enum", "boolean"]),
  required: z.boolean(),
  options: z.array(text(1, 100)).max(20),
});

export const policySchema = z.strictObject({
  schema: z.literal("unveil-policy/1"),
  officeId: uuid,
  sequence: z.number().int().min(1),
  previousPolicyDigest: hex32.nullable(),
  instructions: optionalText(5000),
  questions: z.array(policyQuestionSchema).max(30),
  intakeRoles: z.array(z.enum(["admin", "intake", "reviewer"])).min(1),
  recoveryLinkIds: z.array(uuid).max(4),
  retentionDays: z.number().int().min(1).max(3650),
  acceptingDisclosures: z.boolean(),
  exportDisclaimer: optionalText(1000),
});
export type Policy = z.infer<typeof policySchema>;

export const roleSchema = z.enum(["admin", "intake", "reviewer", "recovery"]);
export type Role = z.infer<typeof roleSchema>;

export const rosterMemberSchema = z.strictObject({
  linkId: uuid,
  address: qorAddress,
  qorexAddress: qorAddress,
  roles: z.array(roleSchema).min(1).max(4),
  cardDigest: hex32,
  displayName: optionalText(120),
});
export type RosterMember = z.infer<typeof rosterMemberSchema>;

export const rosterSchema = z.strictObject({
  schema: z.literal("unveil-roster/1"),
  chainId,
  officeId: uuid,
  sequence: z.number().int().min(1),
  previousRosterDigest: hex32.nullable(),
  policyDigest: hex32,
  members: z.array(rosterMemberSchema).min(1).max(200),
});
export type Roster = z.infer<typeof rosterSchema>;
