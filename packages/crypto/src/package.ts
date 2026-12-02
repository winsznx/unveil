import {
  CHAIN_ID,
  DOMAINS,
  H,
  LIMITS,
  canonicalBytes,
  manifestSchema,
  nowIso,
  parseStrictJson,
  randomBytes,
  randomUuid,
  toB64u,
  type DisclosureForm,
  type Manifest,
} from "@unveil/shared";
import { unzipSync, zipSync, type Zippable } from "fflate";
import type { InspectedFile } from "./files.ts";

/** Fixed timestamp so the same manifest and files always produce the same package bytes. */
const FIXED_MTIME = new Date("1980-01-01T00:00:00Z");

export interface ManifestInput {
  officeId: string;
  disclosureId: string;
  version: number;
  parentVersionDigest: string | null;
  authorLinkId: string;
  policyDigest: string;
  rosterDigest: string;
  form: DisclosureForm;
  files: InspectedFile[];
}

export interface BuiltPackage {
  manifest: Manifest;
  versionDigest: string;
  packageBytes: Uint8Array;
  files: Map<string, Uint8Array>;
}

export const fileDigest = (bytes: Uint8Array): string => H(DOMAINS.file, bytes);
export const versionDigestOf = (manifest: Manifest): string => H(DOMAINS.version, canonicalBytes(manifest));

function nfc<T>(value: T): T {
  if (typeof value === "string") return value.normalize("NFC") as T;
  if (Array.isArray(value)) return value.map(nfc) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nfc(v)])) as T;
  }
  return value;
}

export function buildPackage(input: ManifestInput): BuiltPackage {
  const fileEntries = input.files.map((f) => ({ id: randomUuid(), file: f }));
  fileEntries.sort((a, b) => (a.id < b.id ? -1 : 1));
  const form = nfc(input.form);
  form.contributors.sort((a, b) => (a.id < b.id ? -1 : 1));
  const manifest = manifestSchema.parse({
    schema: "unveil-manifest/1",
    chainId: CHAIN_ID,
    officeId: input.officeId,
    disclosureId: input.disclosureId,
    version: input.version,
    parentVersionDigest: input.parentVersionDigest,
    createdAt: nowIso(),
    authorLinkId: input.authorLinkId,
    policyDigest: input.policyDigest,
    rosterDigest: input.rosterDigest,
    commitSalt: toB64u(randomBytes(32)),
    form,
    files: fileEntries.map(({ id, file }) => ({
      id,
      name: file.name,
      mime: file.mime,
      size: file.bytes.length,
      sha3: fileDigest(file.bytes),
    })),
  });
  const files = new Map(fileEntries.map(({ id, file }) => [id, file.bytes]));
  const packageBytes = zipPackage(manifest, files);
  if (packageBytes.length > LIMITS.maxPackageBytes) throw new Error("PACKAGE_TOO_LARGE");
  return { manifest, versionDigest: versionDigestOf(manifest), packageBytes, files };
}

export function zipPackage(manifest: Manifest, files: Map<string, Uint8Array>): Uint8Array {
  const entries: Zippable = { "manifest.json": [canonicalBytes(manifest), { level: 0, mtime: FIXED_MTIME }] };
  for (const f of manifest.files) {
    const bytes = files.get(f.id);
    if (!bytes) throw new Error(`FILE_MISSING ${f.id}`);
    entries[`files/${f.id}`] = [bytes, { level: 0, mtime: FIXED_MTIME }];
  }
  return zipSync(entries, { level: 0 });
}

export class PackageIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackageIntegrityError";
  }
}

export interface OpenedPackage {
  manifest: Manifest;
  versionDigest: string;
  files: Map<string, Uint8Array>;
}

/**
 * Parse a package with bounded expansion, then require the manifest digest
 * and every file digest to match before anything is shown. Unexpected
 * entries are an integrity failure, not something to ignore.
 */
export function openPackage(bytes: Uint8Array, expectedVersionDigest?: string): OpenedPackage {
  if (bytes.length > LIMITS.maxPackageBytes) throw new PackageIntegrityError("package too large");
  let budget = LIMITS.maxPackageBytes;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (f) => {
        if (f.name !== "manifest.json" && !/^files\/[0-9a-f-]{36}$/.test(f.name)) {
          throw new PackageIntegrityError(`unexpected entry ${f.name}`);
        }
        budget -= f.originalSize;
        if (budget < 0) throw new PackageIntegrityError("package expands beyond its limit");
        return true;
      },
    });
  } catch (err) {
    if (err instanceof PackageIntegrityError) throw err;
    throw new PackageIntegrityError("package is not a valid archive");
  }
  const manifestBytes = entries["manifest.json"];
  if (!manifestBytes) throw new PackageIntegrityError("manifest missing");
  const manifest = manifestSchema.parse(parseStrictJson(manifestBytes, 1024 * 1024));
  const versionDigest = versionDigestOf(manifest);
  if (expectedVersionDigest && versionDigest !== expectedVersionDigest) {
    throw new PackageIntegrityError("manifest does not match the committed version digest");
  }
  const files = new Map<string, Uint8Array>();
  for (const f of manifest.files) {
    const data = entries[`files/${f.id}`];
    if (!data) throw new PackageIntegrityError(`file ${f.id} missing`);
    if (data.length !== f.size || fileDigest(data) !== f.sha3) throw new PackageIntegrityError(`file ${f.name} does not match its digest`);
    files.set(f.id, data);
  }
  if (Object.keys(entries).length !== manifest.files.length + 1) throw new PackageIntegrityError("unexpected extra entries");
  return { manifest, versionDigest, files };
}
