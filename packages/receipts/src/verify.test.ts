import { buildPackage, inspectFiles } from "@unveil/crypto";
import {
  DEFAULT_REST,
  anchorMemo,
  canonicalText,
  randomUuid,
  signedEventDigest,
  utf8,
  type AnchoredStatement,
  type Receipt,
} from "@unveil/shared";
import { describe, expect, it } from "vitest";
import { FIXTURE_PDF, buildFixture, type Fixture } from "./test-fixture.ts";
import { verifyReceiptWith, type ChainReader, type VerifyInput } from "./verify.ts";

type Extra = Omit<VerifyInput, "receiptText" | "rest">;

function verify(fx: Fixture, receipt: Receipt | string = fx.receipt, extra: Extra = {}, reader: ChainReader = fx.reader) {
  const receiptText = typeof receipt === "string" ? receipt : JSON.stringify(receipt);
  return verifyReceiptWith(reader, { receiptText, rest: DEFAULT_REST, now: new Date("2026-12-02T00:00:00.000Z"), ...extra });
}

const texts = (r: { messages: { text: string }[] }) => r.messages.map((m) => m.text).join("\n");

/** Re-commit an edited statement so only the property under test is wrong. */
function recommit(anchored: AnchoredStatement, action: Parameters<typeof anchorMemo>[0]): void {
  anchored.anchor.memo = anchorMemo(action, signedEventDigest(anchored.signed, utf8(anchored.signed.payload)));
}

const confirmingReader = (fx: Fixture): ChainReader => ({
  ...fx.reader,
  lookupAnchor: async (e) => {
    const all = [fx.receipt.officeRoot, ...fx.receipt.rosters.map((r) => r.statement), ...fx.receipt.accountLinks, fx.receipt.submission];
    const height = BigInt(all.find((a) => a.anchor.txHash === e.txHash)?.anchor.height ?? "0");
    return { status: "confirmed", height, blockTime: "", observedVia: DEFAULT_REST, corroborated: true };
  },
});

describe("verifyReceiptWith", () => {
  it("accepts a complete acknowledged receipt without claiming content or latest status", async () => {
    const fx = buildFixture();
    const result = await verify(fx);
    expect(result).toMatchObject({
      schemaValid: "valid",
      submissionSignature: "valid",
      submissionChain: "valid",
      reviewerSignature: "valid",
      reviewerChain: "valid",
      accountBinding: "valid",
      authorityAtEvent: "valid",
      institutionIdentity: "demo",
      contentMatch: "not_checked",
      latestStatus: "not_checked",
      overall: "valid",
      checkedAt: "2026-12-02T00:00:00.000Z",
    });
    expect(texts(result)).toContain("No document selected. Content match has not been checked.");
    expect(texts(result)).toContain("Signature and chain evidence verified.");
    for (const m of result.messages) expect(m.text).not.toContain("—");
  });

  it("accepts an acknowledgement made through a grant", async () => {
    const fx = buildFixture({ withGrant: true });
    const result = await verify(fx, fx.receipt, { envelopeBytes: fx.grantEnvelope });
    expect(result.overall).toBe("valid");
    expect(result.contentMatch).toBe("valid");
  });

  it("reports a submission-only receipt without inventing a review", async () => {
    const fx = buildFixture({ withAcknowledgement: false });
    const result = await verify(fx);
    expect(result.reviewerSignature).toBe("not_applicable");
    expect(result.reviewerChain).toBe("not_applicable");
    expect(result.overall).toBe("valid");
    expect(texts(result)).toContain("Submission verified; no acknowledgement supplied.");
  });

  describe("schema", () => {
    it("rejects malformed JSON", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const result = await verify(fx, "{not json");
      expect(result.schemaValid).toBe("invalid");
      expect(result.overall).toBe("invalid");
    });

    it("rejects unknown fields", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const result = await verify(fx, JSON.stringify({ ...fx.receipt, latest: true }));
      expect(result.schemaValid).toBe("invalid");
      expect(result.overall).toBe("invalid");
    });

    it("rejects duplicate keys that JSON.parse would silently collapse", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const text = JSON.stringify(fx.receipt).replace(
        `"versionDigest":"${fx.receipt.versionDigest}"`,
        `"versionDigest":"${"0".repeat(64)}","versionDigest":"${fx.receipt.versionDigest}"`,
      );
      const result = await verify(fx, text);
      expect(result.schemaValid).toBe("invalid");
      expect(texts(result)).toMatch(/duplicate key versionDigest/);
    });

    it("rejects another chain", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const result = await verify(fx, JSON.stringify({ ...fx.receipt, chainId: "qorechain-vladi" }));
      expect(result.schemaValid).toBe("invalid");
    });
  });

  describe("statements and anchors", () => {
    it("rejects a statement whose bytes no longer match the anchored digest", async () => {
      const fx = buildFixture();
      const receipt = structuredClone(fx.receipt);
      const statement = JSON.parse(receipt.submission.signed.payload) as { body: { versionDigest: string } };
      statement.body.versionDigest = "1".repeat(64);
      receipt.submission.signed.payload = canonicalText(statement);
      const result = await verify(fx, receipt);
      expect(result.submissionSignature).toBe("invalid");
      expect(result.overall).toBe("invalid");
      expect(texts(result)).toContain("Submission: the anchor memo does not commit to this signed statement.");
    });

    it("rejects an anchor memo for the wrong action", async () => {
      const fx = buildFixture();
      const receipt = structuredClone(fx.receipt);
      recommit(receipt.submission, "acknowledgement");
      const result = await verify(fx, receipt);
      expect(result.submissionSignature).toBe("invalid");
      expect(result.overall).toBe("invalid");
    });

    it("rejects a signature that does not verify under the registered key", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const receipt = structuredClone(fx.receipt);
      const pq = receipt.submission.signed.signatures[0]?.signature.pq;
      if (!pq) throw new Error("fixture must be hybrid signed");
      pq.signature = (pq.signature.startsWith("A") ? "B" : "A") + pq.signature.slice(1);
      recommit(receipt.submission, "submission");
      const result = await verify(fx, receipt, {}, confirmingReader(fx));
      expect(result.submissionSignature).toBe("invalid");
      expect(texts(result)).toMatch(/signature by qor1\w+ does not verify/);
    });

    it("rejects classical-only signatures", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const receipt = structuredClone(fx.receipt);
      const entry = receipt.submission.signed.signatures[0];
      if (!entry) throw new Error("fixture must be signed");
      entry.signature.signatureType = "secp256k1";
      delete entry.signature.pq;
      recommit(receipt.submission, "submission");
      const result = await verify(fx, receipt, {}, confirmingReader(fx));
      expect(result.submissionSignature).toBe("invalid");
      expect(texts(result)).toMatch(/classical only/);
    });

    it("rejects an anchor reported at a different height", async () => {
      const fx = buildFixture();
      const receipt = structuredClone(fx.receipt);
      receipt.submission.anchor.height = "111";
      const result = await verify(fx, receipt);
      expect(result.submissionChain).toBe("invalid");
    });

    it("is indeterminate, not valid, when the chain cannot be read", async () => {
      const fx = buildFixture();
      const result = await verify(fx, fx.receipt, {}, {
        ...fx.reader,
        lookupAnchor: async () => {
          throw new Error("could not reach api-testnet.qore.host");
        },
      });
      expect(result.submissionChain).toBe("indeterminate");
      expect(result.reviewerChain).toBe("indeterminate");
      expect(result.overall).toBe("indeterminate");
    });

    it("is indeterminate when a signer's ML-DSA-87 key cannot be resolved", async () => {
      const fx = buildFixture();
      const result = await verify(fx, fx.receipt, {}, { ...fx.reader, pqKeyOf: async () => undefined });
      expect(result.submissionSignature).toBe("indeterminate");
      expect(result.overall).toBe("indeterminate");
    });
  });

  describe("exact version binding", () => {
    it("rejects an acknowledgement of a different version digest", async () => {
      const fx = buildFixture({ ackVersionDigest: "2".repeat(64) });
      const result = await verify(fx);
      expect(result.reviewerSignature).toBe("invalid");
      expect(result.overall).toBe("invalid");
      expect(texts(result)).toMatch(/Receipt does not match this version\. The signed acknowledgement differs in: version digest\./);
    });

    it("rejects a receipt that claims a different version than the signed submission", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const result = await verify(fx, { ...fx.receipt, versionDigest: "3".repeat(64) });
      expect(result.submissionSignature).toBe("invalid");
      expect(texts(result)).toContain("Receipt does not match this version.");
    });
  });

  describe("authority and binding", () => {
    it("rejects an acknowledgement by an account without a review role", async () => {
      const fx = buildFixture({ reviewerRoles: ["recovery"] });
      const result = await verify(fx);
      expect(result.authorityAtEvent).toBe("invalid");
      expect(result.overall).toBe("invalid");
    });

    it("rejects a submission whose signer has no account link in the receipt", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const result = await verify(fx, { ...fx.receipt, accountLinks: [fx.receipt.accountLinks[0] as AnchoredStatement] });
      expect(result.accountBinding).toBe("invalid");
    });

    it("rejects a broken roster chain", async () => {
      const fx = buildFixture({ withAcknowledgement: false });
      const result = await verify(fx, { ...fx.receipt, rosters: fx.receipt.rosters.slice(1) });
      expect(result.authorityAtEvent).toBe("invalid");
    });
  });

  describe("content match", () => {
    it("matches the exact package and each file listed in it", async () => {
      const fx = buildFixture();
      const fileId = fx.pkg.manifest.files[0]?.id ?? "";
      const result = await verify(fx, fx.receipt, { packageBytes: fx.pkg.packageBytes, fileBytes: { fileId, bytes: FIXTURE_PDF } });
      expect(result.contentMatch).toBe("valid");
      expect(result.overall).toBe("valid");
      expect(texts(result)).toContain("File matches the acknowledged disclosure.");
    });

    it("rejects a package for another version", async () => {
      const fx = buildFixture();
      const other = buildPackage({
        ...fx.pkg.manifest,
        files: inspectFiles([{ name: "design.pdf", bytes: FIXTURE_PDF }]),
      });
      const result = await verify(fx, fx.receipt, { packageBytes: other.packageBytes });
      expect(result.contentMatch).toBe("invalid");
      expect(result.overall).toBe("invalid");
    });

    it("rejects a changed file", async () => {
      const fx = buildFixture();
      const fileId = fx.pkg.manifest.files[0]?.id ?? "";
      const result = await verify(fx, fx.receipt, {
        packageBytes: fx.pkg.packageBytes,
        fileBytes: { fileId, bytes: utf8("%PDF-1.4 changed") },
      });
      expect(result.contentMatch).toBe("invalid");
      expect(texts(result)).toContain("File does not match the acknowledged disclosure.");
    });

    it("rejects bytes that are not a package", async () => {
      const fx = buildFixture();
      const result = await verify(fx, fx.receipt, { packageBytes: utf8("not a zip") });
      expect(result.contentMatch).toBe("invalid");
    });

    it("cannot check a lone file without its manifest", async () => {
      const fx = buildFixture();
      const result = await verify(fx, fx.receipt, { fileBytes: { fileId: randomUuid(), bytes: FIXTURE_PDF } });
      expect(result.contentMatch).toBe("indeterminate");
      expect(result.overall).toBe("valid");
    });

    it("compares envelopes by hash", async () => {
      const fx = buildFixture();
      expect((await verify(fx, fx.receipt, { envelopeBytes: fx.envelope })).contentMatch).toBe("valid");
      expect((await verify(fx, fx.receipt, { envelopeBytes: utf8("other") })).contentMatch).toBe("invalid");
    });
  });
});
