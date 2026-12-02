# Security policy

Unveil is a Diana testnet demonstration. It has not been externally audited. QoreSeal 0.1.0, which it uses for encryption, is a pre-1.0 draft awaiting external review.

## Reporting a vulnerability

Report privately through [GitHub private vulnerability reporting](https://github.com/winsznx/unveil/security/advisories/new). Please include the affected route or package, steps to reproduce, and the impact you observed. Do not include real confidential research or private keys in a report.

We aim to acknowledge reports within three days.

## Scope

In scope: the web app, API, worker, receipt verifier, provisioning CLI and the protocol described in `docs/architecture.md`. Out of scope: QoreChain, QoreX and the `@qorechain/*` packages themselves (report those to the QoreChain team), and attacks that require a compromised device or browser (see `docs/threat-model.md`).

## Supported versions

Only the latest commit on `main` is supported.
