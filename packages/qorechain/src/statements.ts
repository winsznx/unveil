import { signRecipientCard, verifyRecipientCard, type RecipientCard, type SealRecipient } from "@qorechain/qoreseal";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { signMessage, verifyMessage, type MessageSignature } from "@qorechain/qoresign";
import { fetchPqKeyStatus, verifyMessageWithChain } from "@qorechain/qoresign/network";
import {
  CARD_MAX_AGE_DAYS,
  CARD_MAX_FUTURE_SKEW_MS,
  CHAIN_ID,
  DOMAINS,
  Hjson,
  canonicalBytes,
  fromUtf8,
  messageSignatureSchema,
  recipientCardSchema,
  sha3Hex,
  statementBytes,
  utf8,
  type RecipientCardJson,
  type SignedStatement,
  type Statement,
} from "@unveil/shared";
import { currentSealKeys, type DedicatedAccount } from "./account.ts";

export function signStatementWith(account: DedicatedAccount, statement: Statement): SignedStatement {
  const bytes = statementBytes(statement);
  const signature = signMessage({
    chainId: CHAIN_ID,
    signer: account.address,
    data: bytes,
    classicalKey: account.classical,
    pqKey: account.pq,
  });
  return {
    payload: fromUtf8(bytes),
    signatures: [{ address: account.address, signature: messageSignatureSchema.parse(signature) }],
  };
}

export function addSignature(signed: SignedStatement, address: string, signature: MessageSignature): SignedStatement {
  return { payload: signed.payload, signatures: [...signed.signatures, { address, signature: messageSignatureSchema.parse(signature) }] };
}

/** Both layers checked against the key each signer has registered on chain now. */
export async function verifySignaturesWithChain(rest: string, signed: SignedStatement): Promise<void> {
  const data = utf8(signed.payload);
  for (const entry of signed.signatures) {
    if (entry.signature.signatureType !== "ml-dsa-87-hybrid" || !entry.signature.pq) throw new Error("CLASSICAL_ONLY_SIGNATURE");
    await verifyMessageWithChain({
      rest,
      chainId: CHAIN_ID,
      signer: entry.address,
      data,
      signature: entry.signature as MessageSignature,
      requirePq: true,
    });
  }
}

/** Offline check with a known ML-DSA-87 public key (historical verification). */
export function verifySignatureWithKey(signed: SignedStatement, address: string, pqPublicKey: Uint8Array): void {
  const entry = signed.signatures.find((s) => s.address === address);
  if (!entry) throw new Error("SIGNER_MISSING");
  verifyMessage({
    chainId: CHAIN_ID,
    signer: address,
    data: utf8(signed.payload),
    signature: entry.signature as MessageSignature,
    pqPublicKey,
    requirePq: true,
  });
}

export function issueCard(account: DedicatedAccount): RecipientCardJson {
  const card = signRecipientCard({
    chainId: CHAIN_ID,
    address: account.address,
    keys: currentSealKeys(account),
    classicalKey: account.classical,
    pqKey: account.pq,
  });
  return recipientCardSchema.parse(card);
}

export function cardDigest(card: RecipientCardJson): string {
  return Hjson(DOMAINS.card, card);
}

export interface VerifiedRecipient {
  address: string;
  recipient: SealRecipient;
  card: RecipientCardJson;
  cardDigest: string;
  kemRegisteredHeight: bigint;
  mlkemFingerprint: string;
}

export class RecipientError extends Error {
  constructor(
    readonly code:
      | "KEM_NOT_REGISTERED"
      | "PQ_NOT_REGISTERED"
      | "WRONG_ALGORITHM"
      | "CARD_INVALID"
      | "CARD_STALE"
      | "CARD_FUTURE"
      | "CARD_KEY_MISMATCH"
      | "CARD_ADDRESS_MISMATCH",
    message: string,
  ) {
    super(message);
    this.name = "RecipientError";
  }
}

/**
 * Resolve a recipient strictly: the KEM registry entry must exist with
 * ML-KEM-1024 (algorithm 2), the card must be signed under both of the
 * account's registered keys, bind the current ML-KEM key and be fresh. No
 * cached key is ever substituted for a failed read.
 */
export async function resolveVerifiedRecipient(rest: string, address: string, card: RecipientCardJson): Promise<VerifiedRecipient> {
  if (card.address !== address) throw new RecipientError("CARD_ADDRESS_MISMATCH", "card belongs to another account");
  const issued = Date.parse(card.issuedAt);
  if (issued - Date.now() > CARD_MAX_FUTURE_SKEW_MS) throw new RecipientError("CARD_FUTURE", "card issued in the future");
  if (Date.now() - issued > CARD_MAX_AGE_DAYS * 86_400_000) throw new RecipientError("CARD_STALE", "card older than 90 days");
  const [kem, pq] = await Promise.all([fetchKemKey({ rest, address }), fetchPqKeyStatus({ rest, address })]);
  if (!kem.registered || !kem.publicKey) throw new RecipientError("KEM_NOT_REGISTERED", "no ML-KEM-1024 key registered");
  if (kem.algorithmId !== 2) throw new RecipientError("WRONG_ALGORITHM", `KEM algorithm ${kem.algorithmId}`);
  if (!pq.registered || !pq.publicKey) throw new RecipientError("PQ_NOT_REGISTERED", "no ML-DSA-87 key registered");
  const fingerprint = sha3Hex(kem.publicKey);
  if (fingerprint !== card.mlkemKeySha3) throw new RecipientError("CARD_KEY_MISMATCH", "card does not bind the registered KEM key");
  let recipient: SealRecipient;
  try {
    recipient = verifyRecipientCard({
      card: card as RecipientCard,
      chainId: CHAIN_ID,
      address,
      pqPublicKey: pq.publicKey,
      mlkemPublicKey: kem.publicKey,
    });
  } catch (err) {
    throw new RecipientError("CARD_INVALID", (err as Error).message);
  }
  if (!recipient.x25519PublicKey) throw new RecipientError("CARD_INVALID", "card has no X25519 key for hybrid mode");
  return {
    address,
    recipient,
    card,
    cardDigest: cardDigest(card),
    kemRegisteredHeight: kem.registeredHeight ?? 0n,
    mlkemFingerprint: fingerprint,
  };
}

export const canonicalCardBytes = (card: RecipientCardJson): Uint8Array => canonicalBytes(card);
