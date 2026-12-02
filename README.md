# Unveil

**Confidential invention disclosure for researchers and technology-transfer offices, with post-quantum encryption and verifiable receipts for every version on QoreChain.**

[![ci](https://github.com/winsznx/unveil/actions/workflows/ci.yml/badge.svg)](https://github.com/winsznx/unveil/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-145B53.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-24-14232E.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-245A88.svg)
![QoreChain Diana](https://img.shields.io/badge/QoreChain-Diana%20testnet-935A10.svg)
[![Live Diana suite](https://img.shields.io/badge/live%20Diana%20suite-20%2F20%20passed-176B46.svg)](docs/verification.md)

Submit unpublished designs, findings and supporting files to an authorized research office. Unveil encrypts the disclosure on your device, records a commitment on QoreChain Diana, and lets an authorized reviewer acknowledge the exact version received. Later revisions require a new acknowledgement.

This is a testnet demonstration, not a patent filing service or an audited production system. Use public or synthetic sample material only.

<p>
  <a href="https://unveil-disclosure.vercel.app"><b>Live app</b></a> ·
  <a href="https://youtu.be/eRvWRMi7pY4"><b>Demo video (73 s)</b></a> ·
  <a href="https://unveil-disclosure.vercel.app/verify"><b>Verify a receipt</b></a> ·
  <a href="docs/verification.md"><b>Live Diana evidence: 20 of 20 passed</b></a> ·
  <a href="docs/architecture.md"><b>Architecture</b></a>
</p>

![Unveil landing page](docs/images/landing.png)

| Open a sealed version | One receipt per exact version | Independent verification |
|---|---|---|
| ![Decrypted disclosure with integrity check](docs/images/workspace-open.png) | ![Version history with V1 acknowledgement kept as historic](docs/images/version-history.png) | ![Receipt verified against Diana](docs/images/receipt-verified.png) |

All three are frames from the production deployment with synthetic sample data.

## What it is

- **Researcher workspace:** a six-step invention disclosure form (invention, contributors and funding, public disclosure history, attachments, review and seal) with encrypted drafts, revisions and exports.
- **Office workspace:** a signed office roster, invitations, an intake inbox, reviewer assignment, encrypted feedback, revision requests, access grants and exact-version acknowledgement.
- **Encryption accounts:** a dedicated on-device QoreChain account per participant, linked to their QoreX identity with two signatures, holding ML-DSA-87 and ML-KEM-1024 keys registered on Diana.
- **Receipts:** a portable `unveil-receipt/1` file and an independent verifier, in the browser and as a CLI, that checks signatures, chain evidence, office authority and optional local files.

## The problem it solves

1. An invention disclosure contains unpublished designs and data that lose value if exposed, and some of it must stay confidential for years.
2. Email and portal uploads leave the receiving service able to read everything.
3. When a researcher revises a disclosure, it is easy to lose track of which version the office actually received and accepted.
4. A receipt from the office's own system is hard for anyone else to check.

Unveil encrypts each version on the researcher's device to recipient keys registered on QoreChain, and has the reviewer sign an acknowledgement bound to that version's digest and anchored on Diana, which anyone can verify later.

## How it works

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/flow-dark.svg">
  <img alt="Unveil flow: the researcher's browser seals a version, the service stores ciphertext, Diana anchors the submission and acknowledgement, and anyone can verify the receipt" src="docs/images/flow-light.svg" width="420">
</picture>
</p>

Green steps run on a participant's device, grey on the Unveil service, amber on QoreChain Diana. Diagram source: [`docs/diagrams/flow.mmd`](docs/diagrams/flow.mmd).

1. A research office publishes a signed roster of recipients. Each recipient's ML-KEM-1024 key is in the QoreChain KEM registry and bound to their account by a recipient card signed under both account keys.
2. The researcher completes the form and attaches files. The browser builds a canonical package whose salted SHA3-256 manifest digest is the version identity.
3. The browser re-reads every recipient key from Diana, seals the package with QoreSeal hybrid mode (ML-KEM-1024 + X25519), uploads only the envelope and signs a submission statement.
4. A 1 uqor hybrid-signed self-send carries the statement digest in its memo. The worker accepts it only after checking the committed transaction.
5. A reviewer opens the version, the browser checks every digest before display, and the reviewer signs an acknowledgement of that exact version, anchored the same way.
6. A revision gets a new digest and a new receipt. The earlier acknowledgement stays in history and never covers it.

## Encrypted Apps requirements, with proof

Each requirement maps to the code that implements it and a Diana transaction from the production run in [docs/verification.md](docs/verification.md).

| Requirement | How Unveil meets it | Code | On Diana |
|---|---|---|---|
| ML-KEM-1024 | Every disclosure, grant, comment and draft is a QoreSeal hybrid envelope (ML-KEM-1024 + X25519); `mlkem`-only mode is never used | [`packages/crypto/src/seal.ts`](packages/crypto/src/seal.ts) | Submission [`AE3E9FB06E…`](https://explore.qore.network/tx/AE3E9FB06EFBAC6401103627C4737574613AA51896FA47FD174D8D00809E1BA5) |
| Registered recipient keys | Recipients publish keys with `MsgRegisterKEMKey`; senders re-read the registry before sealing and never use a cached key | [`packages/qorechain/src/statements.ts`](packages/qorechain/src/statements.ts), [`tx.ts`](packages/qorechain/src/tx.ts) | KEM registration [`FF8A040E75…`](https://explore.qore.network/tx/FF8A040E7552134B240978A5DB48EBA78EBAF10B19B6F7490515B33A484C6C9A), rotation [`70848A55AE…`](https://explore.qore.network/tx/70848A55AE90A295140A7A4BB49FF0BAE00892C2A9F0EC4A48DC0E4466EFC1DE) |
| ML-DSA binding | ML-DSA-87 keys registered with proof of possession; recipient cards signed under both account keys; every statement and anchor hybrid-signed and checked against the registry | [`apps/api/src/signed.ts`](apps/api/src/signed.ts), [`packages/qorechain/src/chain.ts`](packages/qorechain/src/chain.ts) | PQC key registration [`0289D617A9…`](https://explore.qore.network/tx/0289D617A9DD079AD8C049C8C2714CC5701ADF2814D1515CFF508F5FC90C1A1E), acknowledgement [`3DEB18F1A0…`](https://explore.qore.network/tx/3DEB18F1A0BA777B5CA8F5E183195E070E25DD868CD104B02271B7EBA05BE45B) |
| Client-side seal and open | Sealing and opening run in the browser; the service stores ciphertext and checks only its digest; the live suite confirms no plaintext canary reaches storage | [`packages/client/src/flows.ts`](packages/client/src/flows.ts), [`apps/web/src/components/disclosure`](apps/web/src/components/disclosure) | Re-sealed grant [`AF49C20D7C…`](https://explore.qore.network/tx/AF49C20D7C7DD4DC7FD0312EFCE37C1736D12F3A38A6F8E764EB9280A6415B9C) |

## Key features

| Area | Capability |
|---|---|
| Encryption | QoreSeal 0.1.0 hybrid envelopes to keys from the Diana KEM registry; hybrid mode enforced on seal and open |
| Identity | QoreX sign-in with hybrid ML-DSA-87 message signatures; dedicated encryption account linked by two anchored signatures and funded from QoreX through the wallet adapter |
| Versioning | Immutable versions, parent digest links, latest-version checks at signing and at finalization |
| Review | Assignment, encrypted comments and revision requests, re-sealed access grants, close and reopen |
| Office governance | Signed root and roster chain anchored on Diana, invitations, removal that stops future access |
| Receipts | Portable receipt, browser and CLI verifier with valid, invalid, inconclusive and not-checked results, plus an independent `qorechain-pqc` check of every ML-DSA-87 signature |
| Key lifecycle | Encrypted on-device vault, verified backup, KEM key rotation that keeps older versions readable |
| Exports | Readable PDF, canonical package and receipt, generated on the device |
| Service | Metadata-only API, ciphertext-only storage, append-only history, chain reconciliation worker |

## Verified results

| Check | Result | Reproduce |
|---|---|---|
| Unit tests (crypto core, canonical records, verifier) | 40 passed | `pnpm test` |
| Security integration tests against Postgres and S3 storage | 10 passed | `pnpm test:integration` |
| Live Diana scenarios L1 to L5 against the production deployment | 20 of 20 passed, every transaction linked in [docs/verification.md](docs/verification.md) | `pnpm test:live` with `APP_ORIGIN` and `API_BASE` set to the deployment |
| Live V1 and V2 receipts verified from the CLI | Overall VALID, content match valid; a mismatched package and a tampered receipt are rejected | `pnpm verify-receipt --receipt receipt.json --package disclosure.zip` |

## Built during the fest

Everything in this repository was written during Build Before Q-Day, starting from an empty repository on 2 December 2026, with the history kept as it happened (see the commit log and [AI_USAGE.md](AI_USAGE.md)). Reused, with credit: the QoreChain kits (QoreSeal, QoreSign and the QoreChain packages they depend on), the open-source libraries listed below, and the design system of the author's earlier Closeout project, retuned for Unveil.

## How it is built

- Sponsor cryptography only: QoreSeal, QoreSign and the QoreChain SDK do every primitive. Unveil adds canonical records, domain-separated digests and workflow rules.
- One verification implementation shared by the browser and the CLI.
- The browser and the live tests run the same client flows (`packages/client`).
- Nothing is marked confirmed without a committed, successful, hybrid-signed transaction carrying the exact memo.
- Unknown and inaccessible resources look the same to callers.

| Milestone | State |
|---|---|
| Protocol, sealing, signing, anchors | Built |
| API, worker, database with append-only history | Built |
| Researcher and office workspaces, verifier, exports | Built |
| Live Diana runs and public deployment | Built |
| Crypto in a dedicated Web Worker, per-request CSP nonces | Next |
| Archival key-history proofs for receipts | Planned |

## Quick start

Prerequisites: Git, Docker with Compose, Node 24, pnpm 12, and the QoreX wallet on Diana testnet for the browser flow.

```bash
git clone https://github.com/winsznx/unveil && cd unveil
cp .env.example .env
pnpm install --frozen-lockfile
docker compose up -d postgres storage && pnpm db:migrate && pnpm storage:init
pnpm dev
```

Open http://localhost:3000. Replace `SESSION_SECRET` in `.env` with `openssl rand -base64 48` output for anything beyond local use.

## Reproduce the results

1. Unit tests: `pnpm test`.
2. Integration tests (needs the compose services from Quick start): `pnpm test:integration`.
3. Create test accounts on a trusted machine: `pnpm provision-account new --keyfile internal/live/funder.json`, and likewise `researcher`, `reviewer`, `outsider`, `reviewer2` and the matching `-id` files. Fund `funder` with test QOR.
4. Live Diana run against a running stack: `pnpm test:live`. Evidence is written to `internal/live/evidence.json` (git-ignored) and receipts to `internal/live/receipt-v1.json` and `receipt-v2.json`.
5. Verify a receipt independently: `pnpm verify-receipt --receipt internal/live/receipt-v1.json --package internal/live/package-v1.zip`.

## Run it anywhere

| Environment | How |
|---|---|
| Laptop | Quick start above |
| VPS behind Caddy | `deploy/compose.vps.yaml` with `Dockerfile.api` for API and worker, web on any Next.js host |
| Vercel + VPS (this deployment) | Web on Vercel with `/api/v1` rewritten to the API host; API, worker, Postgres and storage on a VPS |

## Command reference

| Command | Purpose |
|---|---|
| `pnpm dev` | Web, API and worker locally |
| `pnpm db:migrate` | Apply SQL migrations |
| `pnpm storage:init` | Create the private ciphertext bucket |
| `pnpm test`, `pnpm test:integration`, `pnpm test:live` | Unit, integration and live Diana suites |
| `pnpm typecheck`, `pnpm build` | Strict typecheck and builds |
| `pnpm provision-account <new\|status\|register\|rotate\|card\|send> --keyfile <path>` | Trusted-device account tool |
| `pnpm verify-receipt --receipt <file> [--package <file>] [--envelope <file>] [--json]` | Independent verifier, exit 0 valid, 1 invalid, 2 inconclusive, 64 usage |

API endpoints are listed in [docs/api.md](docs/api.md).

## Project structure

```text
apps/
  web/          Next.js landing, workspaces and verifier
  api/          Fastify metadata API (/api/v1)
  worker/       chain reconciliation, notifications, retention
packages/
  shared/       canonical records, digests, schemas
  qorechain/    QoreSign and QoreSeal account, registry and transaction adapter
  crypto/       file checks, packages, hybrid seal and open, vault
  client/       flows shared by the browser and live tests
  receipts/     independent receipt verifier
  db/           Drizzle schema and SQL migrations
tools/
  provision-account/  trusted-device account CLI
  verify-receipt/     verifier CLI
tests/
  integration/, security/  API tests against real Postgres and storage
  live/                    Diana scenarios L1 to L5
deploy/         VPS compose stack
docs/           architecture, threat model, API, operations, verification
```

## Documentation

- [docs/architecture.md](docs/architecture.md): components, sponsor API map with source paths, signed records and finalization.
- [docs/threat-model.md](docs/threat-model.md): assets, trust assumptions, controls and deviations from the specification.
- [docs/verification.md](docs/verification.md): live Diana results with transaction links and timings.
- [docs/api.md](docs/api.md): endpoints and conventions.
- [docs/operations.md](docs/operations.md): health, runbook, backups and retention.
- [docs/user-guide.md](docs/user-guide.md) and [docs/privacy.md](docs/privacy.md).
- [AI_USAGE.md](AI_USAGE.md): how AI tools were used and checked.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [SECURITY.md](SECURITY.md) and [CHANGELOG.md](CHANGELOG.md). Open-source libraries used include the QoreChain kits (`@qorechain/qoreseal`, `@qorechain/qoresign`, `@qorechain/sdk`, `@qorechain/pqc` and `@qorechain/wallet-adapter`), CosmJS, noble and scure, Next.js, Fastify, Drizzle, fflate and pdf-lib.

An acknowledgement confirms receipt of an exact version. It is not patent filing, ownership, inventorship or approval.

## License

[Apache-2.0](LICENSE)
