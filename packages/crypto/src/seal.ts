import { open, parseEnvelope, seal, type SealKeyPair } from "@qorechain/qoreseal";
import type { VerifiedRecipient } from "@unveil/qorechain";
import {
  CHAIN_ID,
  DOMAINS,
  H,
  Hjson,
  LIMITS,
  SEAL_PURPOSE,
  canonicalBytes,
  fromUtf8,
  parseStrictJson,
} from "@unveil/shared";
import { openPackage, type OpenedPackage } from "./package.ts";

export interface DisclosureContext {
  officeId: string;
  disclosureId: string;
  version: number;
  versionDigest: string;
}

export const disclosureAad = (c: DisclosureContext): Uint8Array =>
  canonicalBytes({ schema: "unveil-aad/1", chainId: CHAIN_ID, ...c });

export const envelopeHash = (envelope: Uint8Array): string => H(DOMAINS.envelope, envelope);

/** Recipients sorted by address bytes, digested over their card digests. */
export function recipientSetDigest(recipients: Pick<VerifiedRecipient, "address" | "cardDigest">[]): string {
  const sorted = [...recipients].sort((a, b) => (a.address < b.address ? -1 : 1));
  return Hjson(DOMAINS.recipients, sorted.map((r) => ({ address: r.address, cardDigest: r.cardDigest })));
}

function assertRecipients(recipients: VerifiedRecipient[]): void {
  if (recipients.length < 1 || recipients.length > LIMITS.maxRecipients) throw new Error("RECIPIENT_COUNT_OUT_OF_BOUNDS");
  const seen = new Set<string>();
  for (const r of recipients) {
    if (seen.has(r.address)) throw new Error("DUPLICATE_RECIPIENT");
    seen.add(r.address);
    if (!r.recipient.x25519PublicKey) throw new Error("HYBRID_RECIPIENT_REQUIRED");
  }
}

/** Hybrid mode only. `mlkem` mode is never used for disclosures. */
export function sealDisclosure(packageBytes: Uint8Array, recipients: VerifiedRecipient[], ctx: DisclosureContext): Uint8Array {
  assertRecipients(recipients);
  const envelope = seal({
    chainId: CHAIN_ID,
    purpose: SEAL_PURPOSE.disclosure,
    recipients: recipients.map((r) => r.recipient),
    plaintext: packageBytes,
    aad: disclosureAad(ctx),
    mode: "hybrid",
  });
  if (envelope.length > LIMITS.maxEnvelopeBytes) throw new Error("ENVELOPE_TOO_LARGE");
  return envelope;
}

export class OpenFailedError extends Error {
  constructor() {
    super("This envelope could not be opened with your key or failed its integrity check.");
    this.name = "OpenFailedError";
  }
}

function openHybrid(envelope: Uint8Array, purpose: string, aad: Uint8Array, keyring: SealKeyPair[]): Uint8Array {
  if (envelope.length > LIMITS.maxEnvelopeBytes) throw new OpenFailedError();
  let parsed;
  try {
    parsed = parseEnvelope(envelope);
  } catch {
    throw new OpenFailedError();
  }
  if (parsed.mode !== "hybrid") throw new OpenFailedError();
  for (const keys of keyring) {
    try {
      return open({ chainId: CHAIN_ID, purpose, envelope, keys, aad });
    } catch {
      continue;
    }
  }
  throw new OpenFailedError();
}

/** Tries every historical seal key: older versions were sealed to older keys. */
export function openDisclosure(envelope: Uint8Array, keyring: SealKeyPair[], ctx: DisclosureContext): OpenedPackage {
  const packageBytes = openHybrid(envelope, SEAL_PURPOSE.disclosure, disclosureAad(ctx), keyring);
  return openPackage(packageBytes, ctx.versionDigest);
}

export interface FeedbackContext {
  officeId: string;
  disclosureId: string;
  version: number;
  versionDigest: string;
  feedbackId: string;
}

export interface FeedbackBody {
  schema: "unveil-feedback/1";
  feedbackId: string;
  type: "comment" | "revision_request";
  text: string;
  authorAddress: string;
  createdAt: string;
}

const feedbackAad = (c: FeedbackContext) => canonicalBytes({ schema: "unveil-feedback-aad/1", chainId: CHAIN_ID, ...c });

export function sealFeedback(body: FeedbackBody, recipients: VerifiedRecipient[], ctx: FeedbackContext): Uint8Array {
  assertRecipients(recipients);
  if (body.text.length < 1 || body.text.length > 10000) throw new Error("FEEDBACK_LENGTH");
  return seal({
    chainId: CHAIN_ID,
    purpose: SEAL_PURPOSE.feedback,
    recipients: recipients.map((r) => r.recipient),
    plaintext: canonicalBytes(body),
    aad: feedbackAad(ctx),
    mode: "hybrid",
  });
}

export function openFeedback(envelope: Uint8Array, keyring: SealKeyPair[], ctx: FeedbackContext): FeedbackBody {
  const bytes = openHybrid(envelope, SEAL_PURPOSE.feedback, feedbackAad(ctx), keyring);
  const body = parseStrictJson(bytes, 64 * 1024) as FeedbackBody;
  if (body.schema !== "unveil-feedback/1" || body.feedbackId !== ctx.feedbackId) throw new OpenFailedError();
  return body;
}

export interface DraftContext {
  draftId: string;
  ownerAddress: string;
}

const draftAad = (c: DraftContext) => canonicalBytes({ schema: "unveil-draft-aad/1", chainId: CHAIN_ID, ...c });

export function sealDraft(draftJson: unknown, self: VerifiedRecipient | { recipient: VerifiedRecipient["recipient"] }, ctx: DraftContext): Uint8Array {
  return seal({
    chainId: CHAIN_ID,
    purpose: SEAL_PURPOSE.draft,
    recipients: [self.recipient],
    plaintext: canonicalBytes(draftJson),
    aad: draftAad(ctx),
    mode: "hybrid",
  });
}

export function openDraft(envelope: Uint8Array, keyring: SealKeyPair[], ctx: DraftContext): unknown {
  return parseStrictJson(fromUtf8(openHybrid(envelope, SEAL_PURPOSE.draft, draftAad(ctx), keyring)), LIMITS.maxPackageBytes);
}
