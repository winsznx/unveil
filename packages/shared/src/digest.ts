import { sha3_256 } from "@noble/hashes/sha3.js";
import { concatBytes, toHex, utf8 } from "./bytes.ts";
import { canonicalBytes } from "./canonical.ts";

export const DOMAINS = {
  file: "unveil:file:v1",
  version: "unveil:version:v1",
  envelope: "unveil:envelope:v1",
  statement: "unveil:statement:v1",
  signedEvent: "unveil:signed-event:v1",
  roster: "unveil:roster:v1",
  policy: "unveil:policy:v1",
  recipients: "unveil:recipients:v1",
  card: "unveil:card:v1",
  officeName: "unveil:office-name:v1",
  ciphertext: "unveil:ciphertext:v1",
} as const;
export type DigestDomain = (typeof DOMAINS)[keyof typeof DOMAINS];

/** H(domain, value) = SHA3-256(UTF8(domain) || 0x00 || bytes), lowercase hex. */
export function H(domain: DigestDomain, bytes: Uint8Array): string {
  return toHex(sha3_256(concatBytes(utf8(domain), new Uint8Array([0]), bytes)));
}

export function Hjson(domain: DigestDomain, value: unknown): string {
  return H(domain, canonicalBytes(value));
}

export function sha3Hex(bytes: Uint8Array): string {
  return toHex(sha3_256(bytes));
}
