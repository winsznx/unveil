# Threat model

## Assets

Plaintext invention content, attachments, filenames and feedback; dedicated account mnemonics and seal keys; author and reviewer signatures; version links; office authority; availability.

## Trust assumptions

- The participant's device, browser and the JavaScript served by the deployment.
- QoreSeal 0.1.0 and QoreSign 0.2.0 implement their primitives correctly. QoreSeal is a pre-1.0 draft awaiting external review.
- The office root account and its administrators govern the roster honestly.
- The configured Diana REST nodes report committed state correctly. Results are corroborated by a second node when it answers.

## Threats and controls

| Threat | Control | Evidence |
|---|---|---|
| Harvest now, decrypt later | QoreSeal hybrid ML-KEM-1024 + X25519; hybrid mode enforced on seal and open | `packages/crypto/src/crypto.test.ts`, live L2 |
| Server or storage breach | Encryption before upload; ciphertext digest checked on upload and download; no plaintext fields in the schema | `tests/security`, live L2 canary check |
| Recipient substitution | Registry read on every seal, card signed under both account keys, fingerprint comparison, re-check before signing | `resolveVerifiedRecipient`, reservation checks |
| Classical-only forgery | Hybrid signature required for sign-in and statements; anchors require a verified ML-DSA-87 layer | `tests/security`, live L1 |
| Replay | Single-use challenges, per-statement nonce uniqueness, validity windows, idempotency keys | `tests/security` |
| Version confusion | Exact version digest, envelope hash and submission transaction in each acknowledgement; latest-version check at signing and finalization | live L3 |
| Cross-tenant access | Resource-scoped authorization, identical 404 for missing and forbidden | `tests/security` |
| Revoked reviewer | Immediate membership suspension when a roster drops them, recheck at finalization | live L4 |
| Lost key | Encrypted vault backup with verification step, key history, optional disclosed recovery recipient | Keys page, live L5 |
| Malicious files | Content-type detection, DOCX macro refusal, bounded ZIP parsing, download-only attachments | `packages/crypto/src/files.ts` |
| XSS and CSRF | CSP without third-party scripts, React escaping, CSRF token and Origin check | `next.config.ts`, `apps/api/src/session.ts` |
| Chain outage | Pending states, reconciliation with backoff, never a blind resend | `apps/api/src/finalize.ts` |

## Out of scope

Compromised endpoints, malicious code delivery, colluding authorized recipients and coercion. Access already obtained cannot be revoked. Real-world institutional identity is not verified: offices are self-attested.

## Known deviations from the build specification

- Cryptography runs on the page's main thread rather than a dedicated worker. The keys never leave the tab; a worker isolation layer is a planned hardening step.
- The CSP allows `'unsafe-inline'` scripts because Next.js injects inline bootstrap scripts and the app does not yet issue per-request nonces.
- The vault KDF is PBKDF2-HMAC-SHA256 at 600,000 iterations, the documented fallback to Argon2id, chosen so the vault works under the CSP without WebAssembly.
- Historical signature checks use the ML-DSA-87 key registered now. Unveil never rotates ML-DSA keys, and the verifier reports inconclusive rather than valid if a key changed.
