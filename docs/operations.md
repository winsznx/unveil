# Operations

## Processes

`node scripts/start.mjs` runs the web app (port 3000), the API (4000, loopback) and the worker. If one exits, all stop so the platform restarts a consistent set. Migrations run once per deploy with `node --import tsx packages/db/src/migrate.ts`.

## Health

- `GET /api/v1/health/live`: process is up.
- `GET /api/v1/health/ready`: database and bucket reachable; chain reported separately as `up` or `unknown`. A chain outage leaves the app in `degraded`, not down.
- `GET /api/v1/status`: count of operations waiting for chain confirmation.

## Runbook

1. **Operation stuck pending.** Check `/status` and the worker log for the operation ID. Never broadcast a replacement transaction: the worker reconciles the exact hash with backoff up to 30 seconds. A user can press refresh on the disclosure, which calls `/operations/:id/check`.
2. **Chain unavailable.** Writes that need chain reads return `503` with `retryable: true`. Pending operations wait. Nothing is marked confirmed without a committed transaction.
3. **Orphaned anchor.** A confirmed transaction whose action conflicted (newer version, roster change, revoked reviewer) is kept with status `orphaned` and the reason in `last_error`. The user starts again from a fresh reservation.
4. **Credential rotation.** Rotate `SESSION_SECRET` (all sessions end), database and bucket credentials, then redeploy.
5. **Suspected client compromise.** Turn off intake for affected offices in Office settings, warn users, investigate the deployed bundle, and ask participants to rotate encryption keys. Exposed plaintext cannot be recalled.

## Backups

Back up the database and the ciphertext bucket together. To verify a restore, load both into isolated instances, run migrations, then export a receipt for a known version and run `pnpm verify-receipt` against it. Ciphertext digests are rechecked on every download.

## Retention

The worker expires reservations, deletes staged uploads after 24 hours, replaced or deleted drafts immediately and encrypted drafts after `RETENTION_DRAFT_DAYS`. Chain commitments cannot be deleted.
