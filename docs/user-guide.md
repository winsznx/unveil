# User guide

The same guide is served at `/docs` in the app.

1. **Connect QoreX** on Diana testnet and sign the one-time sign-in message.
2. **Create your encryption account.** Unveil creates a separate account on your device and downloads an encrypted backup. Verify the backup in the checklist.
3. **Fund it** with test QOR from QoreX or the faucet, then register the ML-DSA-87 key, the ML-KEM-1024 key, link the account to QoreX and publish your recipient card.
4. **Submit** by choosing an office, completing the form, attaching files and reviewing recipients. Sealing happens on your device.
5. **Review** as an office: invite members, publish the roster, assign reviewers, grant access by re-sealing a version to a reviewer, request revisions and acknowledge the version you opened.
6. **Revise** by preparing a new version. The earlier version and its receipt stay unchanged; the new version needs its own acknowledgement.
7. **Verify** a receipt at `/verify` or with `pnpm verify-receipt --receipt receipt.json --package disclosure.zip`.

An acknowledgement confirms receipt of an exact version. It is not patent filing, ownership, inventorship or approval.
