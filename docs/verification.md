# Verification

Results from the live Diana suite (`pnpm test:live`, source in `tests/live/run.ts`). It drives the same client code the browser uses against a running deployment, with fresh test accounts and synthetic sample material. Every transaction link below is a real Diana transaction.

- Chain: `qorechain-diana`, REST `https://api-testnet.qore.host`
- Deployment under test: https://unveil-disclosure.vercel.app
- SDKs: QoreSeal 0.1.0, QoreSign 0.2.0
- Latest run: 2026-12-02T20:32:08.962Z, **20 of 20 cases passed**

## Latest run

| Case | Scenario | Result | Observed | Time | Transactions |
|---|---|---|---|---|---|
| L1.0 | Fund and register PQ keys for test accounts | Pass | 0 registration transactions | 33.4 s |  |
| L1.researcher | Sign in and link researcher | Pass | link active, card published | 8.0 s |  |
| L1.reviewer | Sign in and link reviewer | Pass | link active, card published | 1.5 s |  |
| L1.outsider | Sign in and link outsider | Pass | link active, card published | 1.7 s |  |
| L1.reviewer2 | Sign in and link reviewer2 | Pass | link active, card published | 3.6 s |  |
| L1.classical | Classical-only sign-in is refused | Pass | SIGNATURE_INVALID | 1.0 s |  |
| L1.replay | Replayed sign-in challenge is refused | Pass | CHALLENGE_INVALID | 1.4 s |  |
| L1.office | Reviewer creates a test research office | Pass | root finalized, roster finalized | 21.1 s | [300BC21BD6](https://explore.qore.network/tx/300BC21BD6A53E40448AF1BF8C6FA2EF247E63FBFFEDB1894CDE038375335701) [0D84A513DB](https://explore.qore.network/tx/0D84A513DB120F9236287A57D8A195FDF1DD76ACD9A66807E581791EA8B53735) |
| L4.invite | Invite reviewer2, accept, publish roster | Pass | roster finalized | 25.1 s | [10EF677298](https://explore.qore.network/tx/10EF677298D8267A733D6E22B6E659BF87BDCA72AA9CF0313D6366D91250329C) |
| L2.submit | Researcher seals and submits V1 | Pass | operation finalized, digest 115f71030b91 | 15.1 s | [AE3E9FB06E](https://explore.qore.network/tx/AE3E9FB06EFBAC6401103627C4737574613AA51896FA47FD174D8D00809E1BA5) |
| L2.ciphertext | Server holds only ciphertext | Pass | 5520 bytes, no canary found | 0.6 s |  |
| L2.outsider | Outsider cannot read metadata or decrypt | Pass | api 404, decrypt failed | 9.5 s |  |
| L3.ack1 | Reviewer opens V1 and acknowledges it | Pass | opened 1 file(s), ack finalized | 17.0 s | [3DEB18F1A0](https://explore.qore.network/tx/3DEB18F1A0BA777B5CA8F5E183195E070E25DD868CD104B02271B7EBA05BE45B) |
| L3.feedback | Reviewer requests a revision with encrypted feedback | Pass | state revision_requested, text length 60 | 4.7 s |  |
| L3.submit2 | Researcher submits V2 with a changed field and file | Pass | V2 finalized; V1 ack confirmed_historic; V2 acks 0; state awaiting_review | 22.3 s | [202069CFAC](https://explore.qore.network/tx/202069CFAC098497011087021E93F1C2D55E662ECE5057413E5C758C58718764) |
| L3.stale | Acknowledging V1 after V2 is refused | Pass | STALE | 1.0 s |  |
| L4.grant | Assign reviewer2 and grant V2 through a re-sealed envelope | Pass | grant finalized, reviewer2 opened 2 files via grant, ack finalized | 20.1 s | [AF49C20D7C](https://explore.qore.network/tx/AF49C20D7C7DD4DC7FD0312EFCE37C1736D12F3A38A6F8E764EB9280A6415B9C) [6C66BBF58E](https://explore.qore.network/tx/6C66BBF58E22409638987177296DC5BD63EB5954134C4D43CD70859C4713CA69) |
| L5.receipts | Export receipts and verify independently | Pass | v1 valid/valid, v2 valid/valid, v1-with-v2-package invalid/invalid, tampered invalid | 40.8 s |  |
| L5.rotate | Researcher rotates the KEM key; V1 still opens with the old key | Pass | rotated to index 4, registry matches, V1 opened true | 6.1 s | [70848A55AE](https://explore.qore.network/tx/70848A55AE90A295140A7A4BB49FF0BAE00892C2A9F0EC4A48DC0E4466EFC1DE) |
| L4.revoke | Remove reviewer2; future downloads refused | Pass | roster finalized, reviewer2 denied | 6.2 s | [AE19B82D81](https://explore.qore.network/tx/AE19B82D8120738333A4A660F885DD8275D0DC43FE3B6AB45A9F538B6E75A784) |

## Timings

Wall-clock time measured in the test client, including chain confirmation where the step waits for it.

| Operation | Samples | Median | Range |
|---|---|---|---|
| sign-in | 4 | 3013 ms | 811 to 7021 ms |
| submit-v1 | 1 | 15097 ms | 15097 to 15097 ms |
| open | 1 | 435 ms | 435 to 435 ms |
| ack | 1 | 16550 ms | 16550 to 16550 ms |
| verify | 2 | 14199 ms | 13052 to 14199 ms |

## All recorded runs

Misses are listed, not hidden.

| Run | Deployment | Passed | Failures |
|---|---|---|---|
| 2026-12-02T20:32:08.962Z | https://unveil-disclosure.vercel.app | 20 of 20 | none |
| 2026-12-02T20:27:28.199Z | https://unveil-disclosure.vercel.app | 7 of 8 | L1.office: error: request to /cosmos/upgrade/v1beta1/applied_plan/v3.1.98 failed |

## What each scenario proves

- **L1** QoreX-format hybrid sign-in, refusal of classical-only and replayed sign-in, dual-signed account links anchored on Diana, ML-DSA-87 and ML-KEM-1024 registration, office trust root and roster anchors.
- **L2** Client-side sealing to registered keys, a stored object that contains none of the plaintext canaries, and an outsider refused by the API and unable to decrypt the envelope.
- **L3** Exact-version acknowledgement, an encrypted revision request, a second version that leaves the first acknowledgement historic, and refusal of a stale acknowledgement.
- **L4** Invitation and roster update, reviewer assignment, a re-sealed access grant opened by the new reviewer, and removal that stops further access.
- **L5** Receipts for both versions verified independently against the chain, a mismatched package and a tampered receipt rejected, and a KEM key rotation after which the older version still opens.

## Earlier runs during development

These runs were recorded only as console logs, so they are summarized here rather than in the table above.

| Run | Deployment | Passed | What failed and what changed |
|---|---|---|---|
| 1 | Local stack | 1 of 8 | The local API restarted under file watching mid-run; the chain registrations (12 transactions) succeeded |
| 2 | Local stack | 18 of 19 | Real receipts reported invalid: the verifier expected the QoreX identity to send account-link anchors. Fixed in `14d5478`; both receipts then verified as valid from the CLI |
| 3 | Production | 19 of 20 | A removed reviewer could still read metadata through an earlier grant. Fixed in `9e988b9` |
| 4 | Production | 19 of 20 | One `fetch failed` while the frontend was being redeployed during the run |
