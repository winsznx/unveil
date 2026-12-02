import { generateSealKeys, recipientOf } from "@qorechain/qoreseal";
import type { VerifiedRecipient } from "@unveil/qorechain";
import { randomUuid, type DisclosureForm } from "@unveil/shared";
import { describe, expect, it } from "vitest";
import { FileRejectedError, inspectFiles } from "./files.ts";
import { PackageIntegrityError, buildPackage, openPackage, zipPackage } from "./package.ts";
import { OpenFailedError, envelopeHash, openDisclosure, sealDisclosure } from "./seal.ts";
import { VaultError, openVault, sealVault } from "./vault.ts";

const form = (): DisclosureForm => ({
  title: "Low-power ultrasonic flow sensor",
  summary: "A clamp-on flow sensor that measures pipe flow with a duty-cycled transducer.",
  details: "The transducer is pulsed at 2 Hz and the time-of-flight difference is integrated over 30 cycles.",
  stage: "prototype",
  applications: "",
  priorArt: "",
  references: [],
  contributors: [{ id: randomUuid(), name: "A. Researcher", affiliation: "Test Lab", contribution: "", email: "", accountAddress: "" }],
  fundingStatus: "none",
  funding: [],
  publicDisclosureStatus: "none",
  publicDisclosures: [],
  relatedMaterial: "",
  otherFields: {},
  consent: { recipientsReviewed: true, policyRead: true, authorityToShare: true },
});

const hex = (n: number) => "a".repeat(n);
const pdf = new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

function recipient(keys = generateSealKeys(), address = "qor1y5z2g8ua5x2xk53nt8v458lfdk3w9z676g9nsn"): [VerifiedRecipient, typeof keys] {
  return [
    { address, recipient: recipientOf(keys), card: {} as VerifiedRecipient["card"], cardDigest: hex(64), kemRegisteredHeight: 1n, mlkemFingerprint: hex(64) },
    keys,
  ];
}

function build() {
  return buildPackage({
    officeId: randomUuid(),
    disclosureId: randomUuid(),
    version: 1,
    parentVersionDigest: null,
    authorLinkId: randomUuid(),
    policyDigest: hex(64),
    rosterDigest: hex(64),
    form: form(),
    files: inspectFiles([{ name: "design.pdf", bytes: pdf }]),
  });
}

describe("package", () => {
  it("reproduces identical bytes from the same manifest and files", () => {
    const p = build();
    expect(zipPackage(p.manifest, p.files)).toEqual(p.packageBytes);
    expect(openPackage(p.packageBytes, p.versionDigest).versionDigest).toBe(p.versionDigest);
  });

  it("rejects a package whose manifest does not match the committed digest", () => {
    const a = build();
    const b = build();
    expect(() => openPackage(a.packageBytes, b.versionDigest)).toThrow(PackageIntegrityError);
  });

  it("rejects a modified attachment", () => {
    const p = build();
    const id = p.manifest.files[0]!.id;
    const tampered = new Map(p.files);
    tampered.set(id, new TextEncoder().encode("%PDF-1.4 changed"));
    expect(() => openPackage(zipPackage(p.manifest, tampered))).toThrow(PackageIntegrityError);
  });

  it("rejects executables and HTML before encryption", () => {
    expect(() => inspectFiles([{ name: "run.exe", bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0]) }])).toThrow(FileRejectedError);
    expect(() => inspectFiles([{ name: "x.txt", bytes: new TextEncoder().encode("<html><script>x</script>") }])).toThrow(FileRejectedError);
  });
});

describe("seal and open", () => {
  it("every included recipient opens, an outsider cannot", () => {
    const p = build();
    const [r1, k1] = recipient();
    const [r2, k2] = recipient(undefined, "qor1vg67t3z78q8yzkfsa9xh9a6u6fdz68clev7wks");
    const ctx = { officeId: p.manifest.officeId, disclosureId: p.manifest.disclosureId, version: 1, versionDigest: p.versionDigest };
    const env = sealDisclosure(p.packageBytes, [r1, r2], ctx);
    expect(openDisclosure(env, [k1], ctx).versionDigest).toBe(p.versionDigest);
    expect(openDisclosure(env, [k2], ctx).versionDigest).toBe(p.versionDigest);
    expect(() => openDisclosure(env, [generateSealKeys()], ctx)).toThrow(OpenFailedError);
  });

  it("fails on a modified envelope, wrong version context or wrong digest", () => {
    const p = build();
    const [r, k] = recipient();
    const ctx = { officeId: p.manifest.officeId, disclosureId: p.manifest.disclosureId, version: 1, versionDigest: p.versionDigest };
    const env = sealDisclosure(p.packageBytes, [r], ctx);
    const flipped = env.slice();
    flipped[flipped.length - 5]! ^= 1;
    expect(() => openDisclosure(flipped, [k], ctx)).toThrow(OpenFailedError);
    expect(() => openDisclosure(env, [k], { ...ctx, version: 2 })).toThrow(OpenFailedError);
    expect(() => openDisclosure(env, [k], { ...ctx, versionDigest: hex(64) })).toThrow(OpenFailedError);
  });

  it("two seals of the same package differ but open to the same version", () => {
    const p = build();
    const [r, k] = recipient();
    const ctx = { officeId: p.manifest.officeId, disclosureId: p.manifest.disclosureId, version: 1, versionDigest: p.versionDigest };
    const a = sealDisclosure(p.packageBytes, [r], ctx);
    const b = sealDisclosure(p.packageBytes, [r], ctx);
    expect(envelopeHash(a)).not.toBe(envelopeHash(b));
    expect(openDisclosure(b, [k], ctx).versionDigest).toBe(p.versionDigest);
  });
});

describe("vault", () => {
  it("round-trips and fails closed on a wrong passphrase", async () => {
    const secrets = { mnemonic: "test words", sealIndexes: [0], address: "qor1y5z2g8ua5x2xk53nt8v458lfdk3w9z676g9nsn", createdAt: "x" };
    const file = await sealVault(secrets, "correct horse battery");
    expect(await openVault(file, "correct horse battery")).toEqual(secrets);
    await expect(openVault(file, "wrong horse battery!")).rejects.toBeInstanceOf(VaultError);
    await expect(sealVault(secrets, "short")).rejects.toBeInstanceOf(VaultError);
  });
});
