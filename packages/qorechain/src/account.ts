import { deriveSealKeys, type SealKeyPair } from "@qorechain/qoreseal";
import {
  addressFromPublicKey,
  deriveCanonicalPqKey,
  deriveClassicalKey,
  type ClassicalKey,
  type PqKeyPair,
} from "@qorechain/qoresign";
import { generateMnemonic, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/**
 * A dedicated Unveil testnet account. It is generated on the participant's
 * device, never derived from a QoreX seed, and the mnemonic is the only
 * secret: classical, ML-DSA-87 and QoreSeal keys all derive from it.
 */
export interface DedicatedAccount {
  mnemonic: string;
  address: string;
  classical: ClassicalKey;
  pq: PqKeyPair;
  /** Seal key pairs by derivation index. The highest index is the current one. */
  sealKeys: Map<number, SealKeyPair>;
  currentSealIndex: number;
}

export function newMnemonic(): string {
  return generateMnemonic(wordlist, 256);
}

export function isValidMnemonic(mnemonic: string): boolean {
  return validateMnemonic(mnemonic.trim(), wordlist);
}

export function accountFromMnemonic(mnemonic: string, sealIndexes: number[] = [0]): DedicatedAccount {
  const words = mnemonic.trim();
  if (!isValidMnemonic(words)) throw new Error("INVALID_MNEMONIC");
  const classical = deriveClassicalKey({ mnemonic: words });
  const address = addressFromPublicKey(classical.publicKey, "secp256k1").bech32;
  const pq = deriveCanonicalPqKey({ mnemonic: words, address });
  const sealKeys = new Map<number, SealKeyPair>();
  for (const index of sealIndexes) sealKeys.set(index, deriveSealKeys({ mnemonic: words, index }));
  return { mnemonic: words, address, classical, pq, sealKeys, currentSealIndex: Math.max(...sealIndexes) };
}

export function currentSealKeys(account: DedicatedAccount): SealKeyPair {
  const keys = account.sealKeys.get(account.currentSealIndex);
  if (!keys) throw new Error("SEAL_KEYS_MISSING");
  return keys;
}

export function withSealIndex(account: DedicatedAccount, index: number): DedicatedAccount {
  const sealKeys = new Map(account.sealKeys);
  if (!sealKeys.has(index)) sealKeys.set(index, deriveSealKeys({ mnemonic: account.mnemonic, index }));
  return { ...account, sealKeys, currentSealIndex: Math.max(account.currentSealIndex, index) };
}
