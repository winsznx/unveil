# AI usage

Unveil was built with AI assistance during the Build Before Q-Day fest. The product has no AI at runtime: no model sees disclosures, and nothing is sent to an AI service.

## Tools

- **Claude Code** (Anthropic), running the Claude Opus 5.5 model in a VS Code session, did most of the implementation: it read the sponsor SDK type declarations and official examples, wrote the code, ran tests and builds, and made the commits listed below.
- Two **Claude Code subagents**, started from that session with written briefs, drafted parts of the work in parallel: the receipt verifier package and its CLI with unit tests (`packages/receipts`, `tools/verify-receipt`), and the web design tokens and UI primitives (`apps/web/src/components/ui`, header, logo). Both stopped early on a usage limit; their output was reviewed, typechecked, tested and integrated in the main session.

## Human contributions

- The project owner wrote the product requirements: the problem, users, the exact-version acknowledgement mechanism, screens and copy, the protocol constraints and the submission rules.
- The owner registered for the fest and created the project page, and handled the manual steps no automation can do (wallet approvals and funding test accounts).
- Decisions taken during the build, such as keeping QoreX for sign-in with a separate on-device encryption account, are recorded in `docs/architecture.md` and `docs/threat-model.md`.

## How the AI work was checked

- Sponsor APIs were taken from the installed `@qorechain/*` type declarations and the official `qoreseal` and `qoresign` example programs, not guessed.
- Every package is typechecked in strict mode (`pnpm typecheck`).
- Unit tests (`pnpm test`) cover the crypto core, canonical records and the verifier. Integration tests (`pnpm test:integration`) run the real API against Postgres and S3-compatible storage.
- The live Diana suite (`pnpm test:live`) exercises the same client code the browser uses against real transactions; its results are reported in `docs/verification.md` with misses included.

## Corrections made during review

- Statement helpers were made generic after the first typecheck showed they lost the action type.
- MinIO images were unavailable, so local storage moved to a digest-pinned SeaweedFS image.
- TypeScript 5.9 was pinned instead of 7.0 for Next.js compatibility.

## Commits

| Commit | Area |
|---|---|
| `499f2ee` | Repository, licence and ignore rules |
| `7f3eb9d` | Protocol, QoreChain adapter, crypto core, provisioning CLI |
| `3d5882f` | API, worker and database |
| `fb262e1` | Receipt verifier, CLI and shared client flows |
| `2836a6e` | Live Diana test harness |
| `f3fdfb3` | Web app |
| `ef08c01` | Container and deployment configuration |
| `aa55d33` | Security integration and property tests |
| `1629c15` | CI |
