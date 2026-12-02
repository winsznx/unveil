import type { Metadata } from "next";
import { PublicPage } from "@/components/shell/PublicPage";
import { Prose } from "@/components/shell/Prose";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <PublicPage width="prose">
      <Prose>
        <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">Privacy</h1>
        <p>Unveil runs on the Diana testnet for demonstration. Do not submit confidential research or personal data you are not allowed to share.</p>
        <h2>What the service stores</h2>
        <ul>
          <li>Your QoreX address, your dedicated encryption account address and an optional display name.</li>
          <li>Public recipient cards, signed statements and transaction references.</li>
          <li>Encrypted envelopes for disclosures, grants, feedback and drafts, with their size and SHA3 digest.</li>
          <li>Opaque disclosure references, workflow states and event timestamps.</li>
        </ul>
        <p>It does not store readable research, titles, filenames, comments or your keys. It runs no analytics, session replay or third-party scripts.</p>
        <h2>What is public</h2>
        <p>Diana transactions reveal account addresses, timing, fees and commitment digests. Office rosters list member addresses and roles. A receipt you export lists the accounts involved; share it only with people who should see that.</p>
        <h2>Retention</h2>
        <ul>
          <li>Encrypted drafts: 30 days.</li>
          <li>Uploads never committed to a version: 24 hours.</li>
          <li>Committed demo ciphertext: 90 days by default, configurable per office.</li>
        </ul>
        <p>Chain commitments cannot be erased. Closing or withdrawing a disclosure is not deletion. Recipients may keep copies they already decrypted.</p>
        <h2>Your choices</h2>
        <p>You can export your disclosures and receipts at any time. To request deletion of your service records, open an issue in the <a href="https://github.com/winsznx/unveil">project repository</a>. Unveil makes no claim of compliance with GDPR, NDPA or other regulations.</p>
      </Prose>
    </PublicPage>
  );
}
