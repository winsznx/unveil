import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { StepsPanel } from "@/components/landing/StepsPanel";
import { MarketingFooter, MarketingHeader } from "@/components/shell/MarketingChrome";
import { MAIN_CONTENT_ID, SkipLink } from "@/components/shell/SkipLink";
import { TestnetBanner } from "@/components/shell/TestnetBanner";
import "./marketing.css";

function Mark({ tone = "accent", children }: { tone?: "accent" | "ink" | "soft"; children: ReactNode }) {
  return <span className={`m-provider m-mark-${tone}`} aria-hidden="true"><b>{children}</b></span>;
}

function Badge({ keep = false, children }: { keep?: boolean; children: ReactNode }) {
  return <span className={`m-badge ${keep ? "m-keep" : "m-close"}`}>{children}</span>;
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="m-eyebrow">
      <span className="m-small-mark" aria-hidden="true">✳</span>
      {children}
    </span>
  );
}

/** A sample of the disclosure workspace with synthetic values, not live data. */
function DisclosureCard(): ReactElement {
  return (
    <div className="m-app-card">
      <div className="m-app-head">
        <span className="m-avatar" aria-hidden="true">U</span>
        <div>
          <strong>UNV-3F9A21C04B</strong>
          <span>Confidential invention disclosure</span>
        </div>
        <span className="m-app-bell" aria-hidden="true">◔</span>
      </div>
      <div className="m-app-panel">
        <div className="m-app-panel-top">
          <span>Recipient keys verified on Diana</span>
          <span className="m-app-chip">Hybrid</span>
        </div>
        <div className="m-app-readout">
          <strong>2</strong>
          <span>of 2 recipients ready</span>
        </div>
        <div className="m-app-rails" aria-label="Version history">
          <div className="m-rail m-rail-preserved">
            <span className="m-rail-line" aria-hidden="true" />
            Version 1 · acknowledged
          </div>
          <div className="m-rail m-rail-closing">
            <span className="m-rail-line" aria-hidden="true" />
            Version 2 · awaiting acknowledgement
          </div>
        </div>
        <div className="m-quick-actions">
          <div><span className="m-quick-icon" aria-hidden="true">≡</span>Prepare</div>
          <div><span className="m-quick-icon" aria-hidden="true">◈</span>Seal</div>
          <div><span className="m-quick-icon" aria-hidden="true">↳</span>Submit</div>
          <div><span className="m-quick-icon" aria-hidden="true">✓</span>Receipt</div>
        </div>
      </div>
      <div className="m-app-grants">
        <div className="m-app-grant">
          <Mark>R</Mark>
          <div>
            <strong>Intake officer</strong>
            <small>ML-KEM-1024 key, card signed</small>
          </div>
          <Badge keep>Recipient</Badge>
        </div>
        <div className="m-app-grant">
          <Mark tone="ink">V</Mark>
          <div>
            <strong>Reviewer</strong>
            <small>Assigned, opens through a grant</small>
          </div>
          <Badge keep>Granted</Badge>
        </div>
        <div className="m-app-grant">
          <Mark tone="soft">O</Mark>
          <div>
            <strong>Outsider</strong>
            <small>Not in the envelope</small>
          </div>
          <Badge>No access</Badge>
        </div>
      </div>
      <div className="m-app-cta">
        <span className="m-dot" aria-hidden="true">↳</span>
        <div>
          <strong>Encrypt and submit version 2</strong>
          <small>Only the envelope leaves this device</small>
        </div>
        <span aria-hidden="true">›</span>
      </div>
    </div>
  );
}

const SECURITY = [
  {
    mark: "K",
    title: "Encrypted to registered keys",
    type: "QoreSeal hybrid",
    copy: "Each recipient publishes an ML-KEM-1024 key in the QoreChain registry. Your browser combines it with X25519, so the envelope holds unless both schemes are broken.",
  },
  {
    mark: "S",
    title: "Keys bound to accounts",
    type: "QoreSign ML-DSA-87",
    copy: "A recipient card ties the encryption key to the account's registered ML-DSA-87 and classical keys. A substituted key fails the check and the submission stops.",
  },
  {
    mark: "D",
    title: "Public commitments, private content",
    type: "QoreChain Diana",
    copy: "Diana records a hybrid-signed commitment to each version and acknowledgement. Addresses, timing and fees are public. Titles, files and comments are not.",
  },
];

export default function LandingPage(): ReactElement {
  return (
    <div className="marketing-site">
      <SkipLink />
      <TestnetBanner />
      <MarketingHeader />

      <main id={MAIN_CONTENT_ID} tabIndex={-1}>
        <section className="m-hero m-container">
          <Eyebrow>For researchers and technology-transfer offices</Eyebrow>
          <h1>Submit your invention before you publish.</h1>
          <p className="m-hero-description">
            Send unpublished designs, findings and supporting files to an authorized research office. Unveil encrypts them on your device and records a verifiable receipt for each submitted version.
          </p>
          <div className="m-actions">
            <Link className="m-button" href="/connect">Start a disclosure</Link>
            <Link className="m-button m-button-secondary" href="/verify">
              Verify a receipt <span aria-hidden="true">▷</span>
            </Link>
          </div>
          <p className="m-hero-note">
            <a href="#workspaces">For research offices</a>
            <span aria-hidden="true">·</span>
            Diana testnet demonstration. Do not upload confidential research.
          </p>

          <div className="m-hero-panels">
            <div className="m-panel-art m-art-neutral">
              <div className="m-float-card">
                <span className="m-float-mark m-float-keep" aria-hidden="true">✓</span>
                <div>
                  <strong>Version 1 acknowledged</strong>
                  <small>Reviewer signed this exact digest</small>
                </div>
                <span className="m-float-value">Receipt</span>
              </div>
              <div className="m-float-card">
                <span className="m-float-mark m-float-close" aria-hidden="true">↳</span>
                <div>
                  <strong>Version 2 submitted</strong>
                  <small>New files, new digest, not yet covered</small>
                </div>
                <span className="m-float-value">Awaiting</span>
              </div>
            </div>
            <div className="m-panel-art m-art-cool m-app-stage">
              <DisclosureCard />
              <div className="m-bubbles" aria-hidden="true">
                <span className="m-bubble">QoreSeal</span>
                <span className="m-bubble">QoreSign</span>
              </div>
            </div>
          </div>
          <p className="m-sample-note">Sample workspace with synthetic values.</p>

          <div className="m-stack-strip">
            <p>Sign in with QoreX. Encrypt with QoreSeal. Commit on QoreChain Diana.</p>
            <div>
              <span><Mark>X</Mark>QoreX</span>
              <i />
              <span><Mark tone="ink">S</Mark>QoreSeal</span>
              <i />
              <span><Mark tone="soft">Q</Mark>QoreSign</span>
            </div>
          </div>
        </section>

        <section id="problem" className="m-container m-section">
          <div className="m-centered-heading">
            <Eyebrow>Why it matters</Eyebrow>
            <h2>Keep the invention confidential. Keep the submission record clear.</h2>
            <p>
              A new attachment or revised design should not silently replace what an office already received. Unveil keeps submitted versions separate and shows precisely which one the reviewer acknowledged.
            </p>
          </div>
          <div className="m-three-up">
            <article className="m-why-card">
              <span className="m-why-icon" aria-hidden="true">↳</span>
              <h3>Every version stands alone</h3>
              <p>A revision gets its own digest and its own receipt. Nothing is overwritten.</p>
              <div className="m-why-inner">
                <h4>Version history</h4>
                <div className="m-field">
                  <span>Version 1 · a41c…07de</span>
                  <div className="m-field-row">
                    <strong>Acknowledged</strong>
                    <span className="m-field-tag"><Mark>1</Mark>Kept</span>
                  </div>
                </div>
                <div className="m-field">
                  <span>Version 2 · 7f3e…c91a</span>
                  <div className="m-field-row">
                    <strong>Awaiting</strong>
                    <span className="m-field-tag"><Mark tone="ink">2</Mark>New</span>
                  </div>
                </div>
                <div className="m-why-meta">
                  <span>Earlier acknowledgements</span>
                  <span>never cover later versions</span>
                </div>
              </div>
            </article>
            <article className="m-why-card is-featured">
              <span className="m-why-icon" aria-hidden="true">◈</span>
              <h3>Readable only by the people you choose</h3>
              <p>The office's signed roster names its recipients. Roles never grant decryption on their own, and the service only ever holds ciphertext.</p>
              <div className="m-why-art m-envelope">
                <div className="m-envelope-row"><strong>Researcher</strong><span>Can open</span></div>
                <div className="m-envelope-row"><strong>Intake officer</strong><span>Can open</span></div>
                <div className="m-envelope-row"><strong>Reviewer</strong><span>After a grant</span></div>
                <div className="m-envelope-row"><strong>Unveil service</strong><span>Ciphertext only</span></div>
              </div>
            </article>
            <article className="m-why-card">
              <span className="m-why-icon" aria-hidden="true">✓</span>
              <h3>A receipt anyone can check</h3>
              <p>Signatures, roster authority and chain evidence verify without logging in or uploading the invention.</p>
              <div className="m-why-inner">
                <div className="m-receipt-success">
                  <span className="m-success-circle" aria-hidden="true">✓</span>
                  <strong>Overall: valid</strong>
                  <p>Signature and chain evidence verified</p>
                </div>
                <div className="m-receipt-lines">
                  <span>Summary</span>
                  <div><span>Submission on Diana</span><strong>Valid</strong></div>
                  <div><span>Acknowledgement</span><strong>Valid</strong></div>
                  <div><span>Local package</span><strong className="m-preserve-text">Matches</strong></div>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section id="how" className="m-container m-section">
          <Eyebrow>How it works</Eyebrow>
          <div className="m-section-heading">
            <div>
              <h2>From invention<br />to acknowledgement.</h2>
            </div>
            <p>
              Choose your research office, encrypt and submit on your device, and receive an acknowledgement for that exact version. Each step is a signed record you can check later.
            </p>
          </div>
          <StepsPanel />
        </section>

        <section id="workspaces" className="m-container m-section">
          <Eyebrow>Two workspaces</Eyebrow>
          <div className="m-section-heading">
            <div>
              <h2>One disclosure,<br />two clear workspaces.</h2>
            </div>
            <p>Researchers prepare and revise. Offices assign, review and acknowledge. Both see the same version history, and neither has to trust the other's copy.</p>
          </div>
          <div className="m-feature-grid">
            <article className="m-feature">
              <span className="m-feature-icon" aria-hidden="true">◎</span>
              <h3>Researcher workspace</h3>
              <p>Prepare the form, attach supporting files and respond to review.</p>
              <div className="m-device">
                <div className="m-device-status"><span>New disclosure</span><span>Step 6 of 6</span></div>
                <h4>Review and seal version 2</h4>
                <div className="m-device-rows">
                  <div><Mark>F</Mark><div><strong>Form</strong><small>Invention, people, funding, public disclosure</small></div><Badge keep>Complete</Badge></div>
                  <div><Mark tone="ink">A</Mark><div><strong>2 attachments</strong><small>Checked on this device</small></div><Badge keep>Ready</Badge></div>
                  <div><Mark tone="soft">C</Mark><div><strong>Consent</strong><small>Recipients reviewed</small></div><Badge keep>Signed</Badge></div>
                </div>
              </div>
              <Link className="m-button m-feature-cta" href="/connect?path=researcher">Researcher workspace</Link>
            </article>
            <article className="m-feature">
              <span className="m-feature-icon" aria-hidden="true">≡</span>
              <h3>Office workspace</h3>
              <p>Assign authorized reviewers, request revisions and acknowledge the exact submission.</p>
              <div className="m-device">
                <div className="m-device-status"><span>Office inbox</span><span>3 open</span></div>
                <h4>Needs a decision</h4>
                <div className="m-device-rows">
                  <div><Mark>1</Mark><div><strong>UNV-3F9A21C04B</strong><small>Version 2 received</small></div><Badge>Review</Badge></div>
                  <div><Mark tone="ink">2</Mark><div><strong>UNV-7C1D0E9A55</strong><small>Revision requested</small></div><Badge>Waiting</Badge></div>
                  <div><Mark tone="soft">3</Mark><div><strong>UNV-0B44E2F810</strong><small>Version 1 acknowledged</small></div><Badge keep>Done</Badge></div>
                </div>
              </div>
              <Link className="m-button m-button-secondary m-feature-cta" href="/connect?path=office">Office workspace</Link>
            </article>
          </div>
        </section>

        <section id="security" className="m-integrations">
          <div className="m-container">
            <div className="m-centered-heading">
              <Eyebrow>Security and evidence</Eyebrow>
              <h2>The research stays off the public chain.</h2>
              <p>
                QoreSeal 0.1.0 is a pre-1.0 draft awaiting external review, and this is a testnet demonstration, not an audited system. A compromised browser, extension or recipient can still read what is shown on screen.
              </p>
            </div>
            <div className="m-integration-cards">
              {SECURITY.map((s) => (
                <article key={s.title}>
                  <Mark>{s.mark}</Mark>
                  <h3>{s.title}</h3>
                  <span>{s.type}</span>
                  <p>{s.copy}</p>
                </article>
              ))}
            </div>
            <Link className="m-button m-button-secondary" href="/security">Read the security model</Link>
          </div>
        </section>

        <section className="m-container">
          <div className="m-final">
            <Eyebrow>Ready when you are</Eyebrow>
            <h2>Have a disclosure to prepare?</h2>
            <p>Connect QoreX, create your encryption account and send your first version to a research office.</p>
            <div className="m-actions">
              <Link href="/connect" className="m-button">Start a disclosure</Link>
              <Link href="/verify" className="m-button m-button-secondary">Verify a receipt</Link>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
