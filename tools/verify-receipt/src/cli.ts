import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { parseArgs } from "node:util";
import { ALLOWED_REST, verifyReceipt, type VerificationResult } from "@unveil/receipts";
import { LIMITS, fromUtf8 } from "@unveil/shared";

const EXIT = { valid: 0, invalid: 1, indeterminate: 2, usage: 64 } as const;

const USAGE = `pnpm verify-receipt --receipt <file> [--package <file>] [--envelope <file>] [--rest <url>] [--json]

  --receipt   unveil-receipt/1 JSON exported from Unveil (required)
  --package   inner disclosure package (disclosure.zip) to compare with the receipt
  --envelope  encrypted envelope (version.qseal) to compare by hash, without decrypting
  --rest      Diana REST gateway, one of: ${ALLOWED_REST.join(", ")}
              (default ${ALLOWED_REST[0]}; the other one corroborates)
  --json      print the structured result instead of the report

Exit codes: 0 valid, 1 invalid, 2 indeterminate or unavailable, 64 malformed invocation.`;

interface Invocation {
  receipt: string;
  package: string | undefined;
  envelope: string | undefined;
  rest: string;
  secondaryRest: string | undefined;
  json: boolean;
}

function usage(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(EXIT.usage);
}

function parseInvocation(): Invocation {
  let values;
  try {
    ({ values } = parseArgs({
      allowPositionals: false,
      strict: true,
      options: {
        receipt: { type: "string" },
        package: { type: "string" },
        envelope: { type: "string" },
        rest: { type: "string" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    }));
  } catch (err) {
    usage((err as Error).message);
  }
  if (values.help) {
    console.log(USAGE);
    process.exit(EXIT.valid);
  }
  if (!values.receipt) usage("--receipt is required.");
  const rest = (values.rest ?? ALLOWED_REST[0]).replace(/\/+$/, "");
  if (!ALLOWED_REST.some((allowed) => allowed === rest)) usage(`--rest ${rest} is not an allowed Diana gateway.`);
  return {
    receipt: values.receipt,
    package: values.package,
    envelope: values.envelope,
    rest,
    secondaryRest: ALLOWED_REST.find((allowed) => allowed !== rest),
    json: values.json,
  };
}

/**
 * Reads at most one byte past the limit: an oversized input still fails the
 * verifier's own size check, without loading an arbitrarily large file.
 */
function readBounded(path: string, flag: string, maxBytes: number): Uint8Array {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch (err) {
    usage(`${flag}: cannot open ${path} (${(err as Error).message}).`);
  }
  try {
    const size = Math.min(fstatSync(fd).size, maxBytes + 1);
    const out = new Uint8Array(size);
    let offset = 0;
    while (offset < size) {
      const n = readSync(fd, out, offset, size - offset, offset);
      if (n === 0) break;
      offset += n;
    }
    return out.subarray(0, offset);
  } finally {
    closeSync(fd);
  }
}

const LABELS: [keyof VerificationResult, string][] = [
  ["schemaValid", "Receipt format"],
  ["submissionSignature", "Submission signature"],
  ["submissionChain", "Submission on chain"],
  ["reviewerSignature", "Acknowledgement signature"],
  ["reviewerChain", "Acknowledgement on chain"],
  ["accountBinding", "Account binding"],
  ["authorityAtEvent", "Authority at event"],
  ["contentMatch", "Content match"],
  ["latestStatus", "Latest status"],
  ["institutionIdentity", "Institution identity"],
];

const LEVEL_TAG = { ok: "ok   ", warn: "warn ", error: "error" } as const;

function report(result: VerificationResult, receiptPath: string): string {
  const width = Math.max(...LABELS.map(([, label]) => label.length)) + 2;
  const lines = [
    "Unveil receipt verification",
    "",
    `${"Receipt".padEnd(width)}${receiptPath}`,
    `${"Checked at".padEnd(width)}${result.checkedAt}`,
    `${"Sources".padEnd(width)}${result.sources.join(", ")}`,
    "",
    ...LABELS.map(([key, label]) => `${label.padEnd(width)}${String(result[key]).replace(/_/g, " ")}`),
    "",
    `${"Overall".padEnd(width)}${result.overall.toUpperCase()}`,
    "",
    ...result.messages.map((m) => `  ${LEVEL_TAG[m.level]}  ${m.text}`),
  ];
  return lines.join("\n");
}

async function main(): Promise<number> {
  const inv = parseInvocation();
  const receiptBytes = readBounded(inv.receipt, "--receipt", LIMITS.maxReceiptBytes);
  const packageBytes = inv.package ? readBounded(inv.package, "--package", LIMITS.maxPackageBytes) : undefined;
  const envelopeBytes = inv.envelope ? readBounded(inv.envelope, "--envelope", LIMITS.maxEnvelopeBytes) : undefined;

  let receiptText: string;
  try {
    receiptText = fromUtf8(receiptBytes);
  } catch {
    console.error(`${inv.receipt} is not UTF-8 text, so it cannot be an Unveil receipt.`);
    return EXIT.invalid;
  }

  let result: VerificationResult;
  try {
    result = await verifyReceipt({ receiptText, packageBytes, envelopeBytes, rest: inv.rest, secondaryRest: inv.secondaryRest });
  } catch (err) {
    console.error(`Verification could not be completed: ${(err as Error).message}`);
    return EXIT.indeterminate;
  }

  console.log(inv.json ? JSON.stringify(result, null, 2) : report(result, inv.receipt));
  return EXIT[result.overall];
}

process.exitCode = await main();
