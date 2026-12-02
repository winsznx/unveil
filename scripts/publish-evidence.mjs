import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

/**
 * Turns the git-ignored live run record into the public evidence page data and
 * docs/verification.md. Only public chain data and observed results are
 * copied: transaction hashes, timings and pass or fail per case.
 */
const [, , evidencePath = "internal/live/evidence.json", ...earlier] = process.argv;
const ev = JSON.parse(readFileSync(evidencePath, "utf8"));
const runs = [evidencePath, ...earlier].map((p) => JSON.parse(readFileSync(p, "utf8")));
const explorer = (h) => `https://explore.qore.network/tx/${h}`;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

mkdirSync("apps/web/public/evidence", { recursive: true });
writeFileSync(
  "apps/web/public/evidence/live-evidence.json",
  JSON.stringify({ generatedAt: ev.generatedAt, chainId: ev.chainId, origin: ev.origin, videoUrl: process.env.VIDEO_URL || undefined, passed: ev.passed, total: ev.total, cases: ev.cases, timingsMs: ev.timingsMs }, null, 2),
);

const rows = ev.cases
  .map((c) => `| ${c.id} | ${c.title} | ${c.pass ? "Pass" : "Fail"} | ${c.observed.replace(/\|/g, "/")} | ${(c.ms / 1000).toFixed(1)} s | ${(c.tx ?? []).filter(Boolean).map((h) => `[${h.slice(0, 10)}](${explorer(h)})`).join(" ")} |`)
  .join("\n");
const timing = Object.entries(ev.timingsMs)
  .map(([k, v]) => `| ${k} | ${v.length} | ${median(v)} ms | ${Math.min(...v)} to ${Math.max(...v)} ms |`)
  .join("\n");
const history = runs
  .map((r) => `| ${r.generatedAt} | ${r.origin} | ${r.passed} of ${r.total} | ${r.cases.filter((c) => !c.pass).map((c) => `${c.id}: ${c.observed}`).join("; ") || "none"} |`)
  .join("\n");

writeFileSync(
  "docs/verification.md",
  `# Verification

Results from the live Diana suite (\`pnpm test:live\`, source in \`tests/live/run.ts\`). It drives the same client code the browser uses against a running deployment, with fresh test accounts and synthetic sample material. Every transaction link below is a real Diana transaction.

- Chain: \`${ev.chainId}\`, REST \`${ev.rest}\`
- Deployment under test: ${ev.origin}
- SDKs: QoreSeal ${ev.sdk.qoreseal}, QoreSign ${ev.sdk.qoresign}
- Latest run: ${ev.generatedAt}, **${ev.passed} of ${ev.total} cases passed**

## Latest run

| Case | Scenario | Result | Observed | Time | Transactions |
|---|---|---|---|---|---|
${rows}

## Timings

Wall-clock time measured in the test client, including chain confirmation where the step waits for it.

| Operation | Samples | Median | Range |
|---|---|---|---|
${timing}

## All recorded runs

Misses are listed, not hidden.

| Run | Deployment | Passed | Failures |
|---|---|---|---|
${history}

## What each scenario proves

- **L1** QoreX-format hybrid sign-in, refusal of classical-only and replayed sign-in, dual-signed account links anchored on Diana, ML-DSA-87 and ML-KEM-1024 registration, office trust root and roster anchors.
- **L2** Client-side sealing to registered keys, a stored object that contains none of the plaintext canaries, and an outsider refused by the API and unable to decrypt the envelope.
- **L3** Exact-version acknowledgement, an encrypted revision request, a second version that leaves the first acknowledgement historic, and refusal of a stale acknowledgement.
- **L4** Invitation and roster update, reviewer assignment, a re-sealed access grant opened by the new reviewer, and removal that stops further access.
- **L5** Receipts for both versions verified independently against the chain, a mismatched package and a tampered receipt rejected, and a KEM key rotation after which the older version still opens.
`,
);
console.log(`wrote docs/verification.md and apps/web/public/evidence/live-evidence.json (${ev.passed}/${ev.total})`);
