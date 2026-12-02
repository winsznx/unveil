import { canonicalBytes, fromB64u, fromUtf8, parseStrictJson, randomBytes, toB64u, utf8 } from "@unveil/shared";

/**
 * unveil-vault/1: the dedicated account's mnemonic and seal key indexes,
 * encrypted under a passphrase with PBKDF2-HMAC-SHA256 (600,000 iterations)
 * and AES-256-GCM through WebCrypto. PBKDF2 is the documented fallback to
 * Argon2id: it runs under a strict CSP with no WebAssembly.
 */
export const VAULT_FORMAT = "unveil-vault/1";
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 12;

export interface VaultSecrets {
  mnemonic: string;
  sealIndexes: number[];
  address: string;
  createdAt: string;
}

export interface VaultFile {
  format: typeof VAULT_FORMAT;
  address: string;
  kdf: { id: "pbkdf2-sha256"; iterations: number; salt: string };
  iv: string;
  ciphertext: string;
}

export class VaultError extends Error {
  constructor(readonly code: "WEAK_PASSPHRASE" | "WRONG_PASSPHRASE_OR_DAMAGED" | "UNSUPPORTED_FORMAT") {
    super(
      code === "WEAK_PASSPHRASE"
        ? `Use a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters.`
        : code === "UNSUPPORTED_FORMAT"
          ? "This file is not an Unveil key backup."
          : "Backup password incorrect or file damaged.",
    );
    this.name = "VaultError";
  }
}

const subtle = () => globalThis.crypto.subtle;

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", utf8(passphrase.normalize("NFC")) as BufferSource, "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const headerAad = (v: Pick<VaultFile, "format" | "address" | "kdf">) =>
  canonicalBytes({ format: v.format, address: v.address, kdf: v.kdf });

export async function sealVault(secrets: VaultSecrets, passphrase: string): Promise<VaultFile> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) throw new VaultError("WEAK_PASSPHRASE");
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kdf = { id: "pbkdf2-sha256" as const, iterations: PBKDF2_ITERATIONS, salt: toB64u(salt) };
  const header = { format: VAULT_FORMAT, address: secrets.address, kdf } as const;
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const ciphertext = await subtle().encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: headerAad(header) as BufferSource },
    key,
    canonicalBytes(secrets) as BufferSource,
  );
  return { ...header, iv: toB64u(iv), ciphertext: toB64u(new Uint8Array(ciphertext)) };
}

export function parseVaultFile(text: string): VaultFile {
  const v = parseStrictJson(text, 64 * 1024) as Partial<VaultFile>;
  if (v.format !== VAULT_FORMAT || v.kdf?.id !== "pbkdf2-sha256" || typeof v.iv !== "string" || typeof v.ciphertext !== "string") {
    throw new VaultError("UNSUPPORTED_FORMAT");
  }
  if (v.kdf.iterations < PBKDF2_ITERATIONS) throw new VaultError("UNSUPPORTED_FORMAT");
  return v as VaultFile;
}

export async function openVault(file: VaultFile, passphrase: string): Promise<VaultSecrets> {
  try {
    const key = await deriveKey(passphrase, fromB64u(file.kdf.salt), file.kdf.iterations);
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromB64u(file.iv) as BufferSource, additionalData: headerAad(file) as BufferSource },
      key,
      fromB64u(file.ciphertext) as BufferSource,
    );
    const secrets = parseStrictJson(fromUtf8(new Uint8Array(plain)), 64 * 1024) as VaultSecrets;
    if (secrets.address !== file.address) throw new VaultError("WRONG_PASSPHRASE_OR_DAMAGED");
    return secrets;
  } catch (err) {
    if (err instanceof VaultError) throw err;
    throw new VaultError("WRONG_PASSPHRASE_OR_DAMAGED");
  }
}
