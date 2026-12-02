import { z } from "zod";
import { canonicalBytes } from "./canonical.ts";
import { LIMITS } from "./constants.ts";
import { DOMAINS, H, Hjson } from "./digest.ts";
import {
  b64u32,
  chainId,
  hex32,
  isoMs,
  messageSignatureSchema,
  qorAddress,
  roleSchema,
  uuid,
} from "./schemas.ts";

const header = {
  schema: z.literal("unveil-statement/1"),
  chainId,
  origin: z.url().max(200),
  id: uuid,
  actorAddress: qorAddress,
  accountLinkId: uuid.nullable(),
  issuedAt: isoMs,
  expiresAt: isoMs,
  nonce: b64u32,
};

const s = <A extends string, B extends z.ZodRawShape>(action: A, body: B) =>
  z.strictObject({ ...header, action: z.literal(action), body: z.strictObject(body) });

export const signInStatement = s("sign-in", { challengeId: uuid, purpose: z.literal("session") });

export const accountLinkStatement = s("account-link", {
  linkId: uuid,
  qorexAddress: qorAddress,
  dedicatedAddress: qorAddress,
  challengeId: uuid,
});

export const officeRootStatement = s("office-root", {
  officeId: uuid,
  publicNameDigest: hex32,
  rootAddress: qorAddress,
  rootLinkId: uuid,
  policyDigest: hex32,
  trustKind: z.enum(["demo", "self_attested"]),
});

export const rosterStatement = s("roster", {
  officeId: uuid,
  sequence: z.number().int().min(1),
  previousRosterDigest: hex32.nullable(),
  rosterDigest: hex32,
  policyDigest: hex32,
});

export const inviteStatement = s("invite", {
  officeId: uuid,
  inviteId: uuid,
  invitedQorexAddress: qorAddress,
  role: roleSchema,
  rosterDigest: hex32,
});

export const acceptStatement = s("accept", {
  officeId: uuid,
  inviteId: uuid,
  linkId: uuid,
  role: roleSchema,
  cardDigest: hex32,
});

export const submissionStatement = s("submission", {
  officeId: uuid,
  disclosureId: uuid,
  version: z.number().int().min(1),
  parentVersionDigest: hex32.nullable(),
  versionDigest: hex32,
  envelopeHash: hex32,
  recipientSetDigest: hex32,
  rosterDigest: hex32,
  policyDigest: hex32,
  reservationId: uuid,
});

export const acknowledgementStatement = s("acknowledgement", {
  officeId: uuid,
  disclosureId: uuid,
  version: z.number().int().min(1),
  versionDigest: hex32,
  originalEnvelopeHash: hex32,
  openedEnvelopeHash: hex32,
  submissionStatementDigest: hex32,
  submissionTxHash: z.string().regex(/^[0-9A-F]{64}$/),
  reviewerRosterDigest: hex32,
  reviewerGrantId: uuid.nullable(),
  textCode: z.literal("RECEIVED_EXACT_VERSION"),
});

export const grantStatement = s("grant", {
  officeId: uuid,
  disclosureId: uuid,
  version: z.number().int().min(1),
  versionDigest: hex32,
  grantId: uuid,
  newEnvelopeHash: hex32,
  recipientLinkId: uuid,
  recipientAddress: qorAddress,
  recipientCardDigest: hex32,
  sourceEnvelopeHash: hex32,
  rosterDigest: hex32,
  originalSubmissionDigest: hex32,
});

export const feedbackStatement = s("feedback", {
  officeId: uuid,
  disclosureId: uuid,
  version: z.number().int().min(1),
  versionDigest: hex32,
  feedbackEnvelopeHash: hex32,
  recipientSetDigest: hex32,
  rosterDigest: hex32,
  feedbackType: z.enum(["comment", "revision_request"]),
});

export const assignmentStatement = s("assignment", {
  officeId: uuid,
  disclosureId: uuid,
  versionDigest: hex32,
  assigneeLinkId: uuid,
  rosterDigest: hex32,
  expectedEventSeq: z.number().int().min(0),
});

export const statusStatement = s("status", {
  officeId: uuid,
  disclosureId: uuid,
  versionDigest: hex32,
  status: z.enum(["close", "reopen", "withdraw"]),
  rosterDigest: hex32.nullable(),
  expectedEventSeq: z.number().int().min(0),
});

export const statementSchema = z.discriminatedUnion("action", [
  signInStatement,
  accountLinkStatement,
  officeRootStatement,
  rosterStatement,
  inviteStatement,
  acceptStatement,
  submissionStatement,
  acknowledgementStatement,
  grantStatement,
  feedbackStatement,
  assignmentStatement,
  statusStatement,
]);
export type Statement = z.infer<typeof statementSchema>;
export type StatementAction = Statement["action"];
export type StatementOf<A extends StatementAction> = Extract<Statement, { action: A }>;

export const signerEntrySchema = z.strictObject({ address: qorAddress, signature: messageSignatureSchema });
export type SignerEntry = z.infer<typeof signerEntrySchema>;

/**
 * The exact UTF-8 bytes that were signed travel with the signatures, so a
 * verifier never has to re-serialize a statement to check it.
 */
export const signedStatementSchema = z.strictObject({
  payload: z.string().max(LIMITS.maxStatementBytes),
  signatures: z.array(signerEntrySchema).min(1).max(2),
});
export type SignedStatement = z.infer<typeof signedStatementSchema>;

export function statementBytes(statement: Statement): Uint8Array {
  const bytes = canonicalBytes(statement);
  if (bytes.length > LIMITS.maxStatementBytes) throw new Error("statement exceeds 4096 bytes");
  return bytes;
}

export function statementDigest(payloadBytes: Uint8Array): string {
  return H(DOMAINS.statement, payloadBytes);
}

export function signedEventDigest(signed: SignedStatement, payloadBytes: Uint8Array): string {
  const signers = [...signed.signatures].sort((a, b) => (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
  return Hjson(DOMAINS.signedEvent, { statementDigest: statementDigest(payloadBytes), signers });
}
