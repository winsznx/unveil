# Architecture

Unveil keeps research plaintext and private keys on the participant's device. The service routes ciphertext and signed metadata; Diana holds public commitments.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/arch-dark.svg">
  <img alt="Unveil architecture: participant browser, metadata-only service and QoreChain Diana" src="images/arch-light.svg" width="900">
</picture>

Diagram source: [`diagrams/architecture.mmd`](diagrams/architecture.mmd).

## Components

| Path | Role |
|---|---|
| `packages/shared` | RFC 8785 canonical records, domain-separated SHA3-256 digests, zod schemas for manifests, statements, rosters, policies and receipts |
| `packages/qorechain` | Dedicated account derivation, ML-DSA-87 and ML-KEM-1024 registration, hybrid memo anchors, strict recipient-card resolution, anchor checks |
| `packages/crypto` | Content-based file checks, deterministic packages, QoreSeal hybrid seal and open, passphrase vault |
| `packages/client` | Flows shared by the browser and the live tests: sign-in, linking, offices, submit, open, acknowledge, grant, feedback |
| `packages/receipts` | Independent receipt verifier used by `/verify` and the CLI |
| `packages/db` | Drizzle schema and SQL migrations, including append-only triggers |
| `apps/api` | Metadata API, authorization, object storage, receipt export |
| `apps/worker` | Confirms anchors and finalizes actions, delivers notifications, enforces retention |
| `apps/web` | Landing, researcher and office workspaces, verifier |
| `tools/provision-account` | Trusted-device CLI for the same dedicated account protocol |
| `tools/verify-receipt` | Receipt verifier CLI |

## Sponsor integration

| Capability | Sponsor API | Source |
|---|---|---|
| Hybrid envelope to registered keys | `@qorechain/qoreseal` `seal`, `open`, `parseEnvelope` (mode `hybrid`) | `packages/crypto/src/seal.ts` |
| Recipient key discovery and binding | `fetchKemKey`, `verifyRecipientCard`, `signRecipientCard`, `buildRegisterKemKeyMessage` | `packages/qorechain/src/statements.ts`, `tx.ts` |
| Dedicated account keys | `deriveClassicalKey`, `deriveCanonicalPqKey`, `deriveSealKeys` | `packages/qorechain/src/account.ts` |
| ML-DSA-87 enrollment | `buildRegisterPqKeyMessage`, `signHybrid` (`classicalOnly` bootstrap) | `packages/qorechain/src/tx.ts` |
| Hybrid transactions | `signHybrid`, `simulateTx`, `submitWithSignBytesFallback` | `packages/qorechain/src/tx.ts` |
| Statement signatures | `signMessage`, `verifyMessage`, `verifyMessageWithChain` | `packages/qorechain/src/statements.ts`, `apps/api/src/signed.ts` |
| QoreX sign-in | `window.qorex.native.signArbitrary` (message-signing-v1) | `apps/web/src/lib/qorex.ts`, `apps/api/src/routes/auth.ts` |
| Anchor verification | `inspectTransaction` (memo, signer, PQ layer, tier) | `packages/qorechain/src/chain.ts` |
| Fee rate | `@qorechain/sdk` `fetchMinGasPriceUqor`, `MIN_GAS_PRICE_FLOOR_UQOR` | `packages/qorechain/src/tx.ts` |
| Independent ML-DSA-87 check in receipts | `@qorechain/pqc` `mldsa87.verify` over QoreSign `messagePqSignBytes` | `packages/receipts/src/verify.ts` |
| Funding the encryption account from QoreX | `@qorechain/wallet-adapter` `qorexSignAndBroadcast`, `isQorexRejection` | `apps/web/src/app/setup/account/page.tsx` |

## Signed records and anchors

Every action is a canonical JSON statement with a chain id, origin, nonce and validity window, signed in QoreSign message-signing-v1 format. `signedEventDigest = H("unveil:signed-event:v1", JCS({statementDigest, signers}))`. Anchored actions (`link`, `root`, `roster`, `sub`, `ack`, `grant`) are committed by a 1 uqor hybrid-signed self-send whose memo is `unveil:v1:<code>:<signedEventDigest>`. The worker accepts an anchor only when the committed transaction succeeded, came from the expected account, carries exactly that memo, has a single `MsgSend`, and its ML-DSA-87 layer verifies against the registered key. A second node corroborates when available.

## Version identity

`versionDigest = H("unveil:version:v1", JCS(manifest))`. The manifest is salted with 32 random bytes and lists each file's `H("unveil:file:v1", bytes)`. Packages are STORE-mode ZIPs with fixed timestamps, so a re-sealed grant reproduces the exact manifest and file digests with a fresh envelope. The seal context binds `chainId`, office, disclosure, version and version digest as AEAD associated data.

## Finalization

Submissions reserve the next version under a row lock with a unique active reservation per disclosure. The worker finalizes in one transaction: it rechecks the reservation, the parent digest, the roster and every recipient card, then inserts the version and advances the latest pointer. Any conflict marks the anchor `orphaned` instead of overwriting history. Earlier acknowledgements become `confirmed_historic` when a new version lands.
