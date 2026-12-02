# API

Base path `/api/v1`, same origin as the web app. JSON UTF-8 except ciphertext uploads and downloads (`application/octet-stream`). Every private response is `Cache-Control: no-store`.

## Conventions

- **Session:** HttpOnly cookie `__Host-unveil_session` (`unveil_session` on plain-HTTP localhost), 12 hour maximum, 30 minute idle timeout.
- **Writes:** require `X-CSRF-Token` and an `Origin` equal to `APP_ORIGIN`.
- **Signed mutations:** body carries `{ signed: { payload, signatures: [{ address, signature }] } }` where `payload` is the exact RFC 8785 statement text and `signature` is a QoreSign message-signing-v1 object. The API re-parses, checks canonical form, chain, origin, validity window and both signature layers against Diana.
- **Anchored mutations** return `202` with an operation `{ id, state, expectedMemo, expectedSigner }`. The client broadcasts the hybrid-signed anchor and posts the hash to `/operations/:id/transaction`. The worker finalizes after checking the committed transaction.
- **Idempotency:** anchored mutations take an `idempotencyKey` UUID; the same key with a different body returns `409`.
- **Errors:** `{ error: { code, message, retryable, requestId, fieldErrors? } }`. `404` is returned both for missing items and items you cannot access.

## Endpoints

| Method and path | Purpose | Who |
|---|---|---|
| POST `/auth/challenges` | Single-use sign-in or account-link statement to sign | Anyone (rate limited) |
| POST `/auth/sessions` | Verify hybrid QoreX signature, create session | Anyone |
| GET `/auth/session` | Current session and linked account | Signed in |
| POST `/auth/session/csrf` | Rotate CSRF token after reload | Signed in, same origin |
| DELETE `/auth/session` | Sign out | Signed in |
| POST `/accounts/links` | Dual-signed QoreX and dedicated account link, anchored | Signed in |
| GET `/accounts/me` | Links and recipient card history | Signed in |
| POST `/accounts/cards` | Publish a recipient card after strict chain verification | Linked account |
| GET `/accounts/cards/:address` | Public current recipient card | Anyone |
| GET `/offices`, GET `/offices/:id` | Directory, trust root, policy and signed roster | Anyone |
| POST `/offices` | Create office: root and genesis roster statements, two anchors | Linked account |
| POST `/offices/:id/rosters` | New signed roster and policy, anchored | Administrator |
| GET `/offices/:id/recipients` | Eligible recipients with cards for sealing | Signed in |
| GET `/offices/:id/members` | Roster, history, revoked members | Office member |
| GET `/offices/:id/inbox` | Disclosure metadata, reviewers see assigned only | Office member |
| POST, GET `/offices/:id/invitations` | Signed invitations | Administrator |
| GET `/me/invitations`, POST `/invitations/:id/accept` | Accept with a signed statement | Invitee |
| GET `/me/offices`, GET, PATCH `/me` | Memberships and profile | Signed in |
| POST, GET `/disclosures`, GET `/disclosures/:id` | Opaque disclosure shells and detail | Author or office |
| POST `/disclosures/:id/reservations`, DELETE `/reservations/:id` | Reserve the next version with recipient cards | Author |
| POST `/objects/uploads`, PUT, GET `/objects/:id/content` | Ciphertext upload capability, digest-checked upload and download | Owner or recipient |
| POST `/disclosures/:id/submissions` | Signed submission, anchored | Author |
| POST `/disclosures/:id/assignments` | Signed reviewer assignment | Admin or intake |
| POST `/disclosures/:id/status` | Signed close, reopen or withdraw | Office or author |
| POST `/versions/:id/acknowledgements` | Signed exact-version acknowledgement, anchored | Assigned reviewer, intake or admin with key access |
| POST `/versions/:id/grants`, POST `/grants/:id/revoke` | Re-sealed access grant (anchored), remove future access | Member who can open / admin |
| POST `/versions/:id/feedback` | Encrypted comment or revision request | Author or reviewer |
| GET `/versions/:id/receipt` | Portable `unveil-receipt/1` | Author or office |
| GET `/operations/:id`, POST `/operations/:id/transaction`, `/check`, `/cancel` | Anchor lifecycle | Operation owner |
| GET, PATCH `/notifications` | In-app notifications without content | Signed in |
| GET `/chain/:kind/:value` | Allowlisted public chain reads (`account`, `kem`, `tx`) | Anyone (rate limited) |
| GET `/health/live`, `/health/ready`, `/status` | Liveness, readiness and pending operations | Anyone |
