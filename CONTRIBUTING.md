# Contributing

1. Fork and create a branch from `main`.
2. Run the local stack (see README Quick start) and keep `pnpm typecheck`, `pnpm test` and `pnpm test:integration` passing.
3. Use conventional, scoped commit messages, for example `fix(receipts): reject a grant whose envelope hash differs`.
4. Never commit secrets, key files, `.env`, recorded videos or real confidential material.
5. User-facing copy follows `apps/web` conventions: plain sentences and no em dashes.
6. Changes to signed record formats need a schema version bump and tests for the old and new forms.

Security issues go through `SECURITY.md`, not public issues.
