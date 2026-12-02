import type { Metadata } from "next";
import { PublicPage } from "@/components/shell/PublicPage";
import { Prose } from "@/components/shell/Prose";

export const metadata: Metadata = { title: "Security model" };

export default function SecurityPage() {
  return (
    <PublicPage width="prose">
      <Prose>
        <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">Security model</h1>
        <p>Unveil is a Diana testnet demonstration. It has not been audited and is not FIPS certified. Use public or synthetic material only.</p>
        <h2>What is protected</h2>
        <ul>
          <li>Disclosure forms, attachment bytes, filenames, titles, feedback and drafts are encrypted in your browser before upload. The service stores ciphertext and routing metadata only.</li>
          <li>Each envelope is sealed with QoreSeal 0.1.0 in hybrid mode: ML-KEM-1024 (FIPS 203) combined with X25519, a SHA3-256 combiner, HKDF-SHA-256 and AES-256-GCM. Hybrid mode is required for every submission; the ML-KEM-only mode is never used.</li>
          <li>Recipient keys come from the QoreChain KEM registry and are accepted only with a recipient card signed under the account's registered ML-DSA-87 (FIPS 204) and classical keys. A missing, stale or mismatched card blocks sealing.</li>
          <li>Submissions, acknowledgements, grants, rosters and account links are signed statements. Both signature layers are verified against keys registered on Diana, and anchored actions are committed by a hybrid-signed native transaction whose memo carries the statement digest.</li>
          <li>Each version is identified by a salted SHA3-256 digest of its canonical manifest. An acknowledgement binds that digest, the envelope the reviewer opened and the submission transaction. A revision has a new digest and needs a new acknowledgement.</li>
        </ul>
        <h2>What is not protected</h2>
        <ul>
          <li>Metadata: account addresses, timing, fees and commitment digests are public on Diana. The service sees ciphertext size, recipient count and which accounts take part.</li>
          <li>Your device and browser: a compromised browser, extension or operating system can read what you decrypt. The deployed JavaScript is part of the trusted computing base; a malicious code delivery could exfiltrate plaintext.</li>
          <li>Recipients: anyone who can open a version can copy it. Removing a member prevents new grants and future versions; it cannot recall what they already decrypted.</li>
          <li>Lost keys: if you lose your key backup and passphrase and no recovery recipient was named, your disclosures cannot be recovered. There is no support reset.</li>
        </ul>
        <h2>Trust model for receipts</h2>
        <p>The verifier reads transactions and keys from public Diana REST nodes and corroborates with a second node when available. This is not a light-client proof. Signatures are checked against the ML-DSA-87 key each account has registered now; if that key changed, historical results are reported as inconclusive rather than valid. Offices are self-attested: cryptography proves who signed the roster, not that the office is a real institution.</p>
        <h2>Why two accounts</h2>
        <p>QoreX does not let websites request ML-KEM key registration. Unveil keeps QoreX for sign-in and creates a dedicated encryption account on your device. Both sign the same link statement, which is anchored on Diana. Unveil never asks for your QoreX recovery phrase.</p>
        <h2>Application controls</h2>
        <ul>
          <li>Single-use, five-minute sign-in challenges; HttpOnly session cookie; CSRF token and Origin check on every write.</li>
          <li>Resource-scoped authorization: unknown and inaccessible items return the same response.</li>
          <li>Content Security Policy with no third-party scripts, analytics or fonts.</li>
          <li>Local key vault encrypted with AES-256-GCM under a PBKDF2-HMAC-SHA256 key (600,000 iterations), locked after 10 minutes without activity.</li>
          <li>Submitted versions, signed statements, feedback and events are append-only in the database.</li>
        </ul>
        <h2>Reporting a vulnerability</h2>
        <p>Use <a href="https://github.com/winsznx/unveil/security">GitHub private vulnerability reporting</a> for this repository.</p>
      </Prose>
    </PublicPage>
  );
}
