import type { Metadata } from "next";
import { PublicPage } from "@/components/shell/PublicPage";
import { Prose } from "@/components/shell/Prose";

export const metadata: Metadata = { title: "Documentation" };

export default function DocsPage() {
  return (
    <PublicPage width="prose">
      <Prose>
        <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">Documentation</h1>
        <p>An acknowledgement confirms that an authorized reviewer received an exact version. It is not patent filing, ownership, inventorship or approval of the invention.</p>
        <h2>1. Connect QoreX</h2>
        <p>Install the QoreX extension or open Unveil in the QoreX mobile browser with testnet enabled. Select Diana. Sign the one-time sign-in message. Your QoreX account needs its ML-DSA-87 key registered.</p>
        <h2>2. Create your encryption account</h2>
        <p>Unveil creates a separate account on your device and downloads an encrypted backup. Verify the backup from the checklist before relying on it. Keep the file and passphrase safe: there is no reset.</p>
        <h2>3. Fund and register keys</h2>
        <p>Send test QOR to the encryption account from QoreX or the <a href="https://dashboard.qorechain.io/faucet">faucet</a>. Then register the ML-DSA-87 key, register the ML-KEM-1024 key, link the account to QoreX and publish your recipient card. Each step is a Diana transaction you can open in the explorer.</p>
        <h2>4. Submit a disclosure</h2>
        <p>Choose an office, complete the form, attach files and review the recipients. Unveil reserves the next version, checks every recipient key on Diana, seals the package on your device, uploads the envelope, then signs and anchors the submission.</p>
        <h2>5. Review as an office</h2>
        <p>Create an office to become its administrator. Invite members by QoreX address; once they accept, publish a roster that includes them. Assign reviewers, grant them access by re-sealing a version to their key, request revisions with encrypted feedback and acknowledge the version you opened.</p>
        <h2>6. Revise</h2>
        <p>Prepare a revision to decrypt the latest version into a new draft. The submitted version and its receipt stay unchanged. The new version needs a new acknowledgement.</p>
        <h2>7. Verify a receipt</h2>
        <p>Use the <a href="/verify">browser verifier</a> or the command line from a clean checkout:</p>
        <pre className="overflow-x-auto rounded-lg bg-sunken p-3 font-mono text-sm">pnpm verify-receipt --receipt receipt.json --package disclosure.zip</pre>
        <p>Exit codes: 0 valid, 1 invalid, 2 inconclusive or unavailable, 64 malformed invocation.</p>
        <h2>Limits</h2>
        <ul>
          <li>Up to 10 files, 20 MiB each and 40 MiB in total.</li>
          <li>PDF, PNG, JPEG, TXT, CSV and DOCX. Executables, HTML, SVG, scripts, archives and macro-enabled documents are refused.</li>
          <li>Up to 16 recipients per version.</li>
        </ul>
      </Prose>
    </PublicPage>
  );
}
