import { ArrowRight, BadgeCheck, Building2, FileLock2, FlaskConical, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { AckSchematic, OfficeSchematic, SealSchematic } from "@/components/landing/Schematics";
import { PublicFooter } from "@/components/shell/PublicFooter";
import { PublicHeader } from "@/components/shell/PublicHeader";
import { MAIN_CONTENT_ID } from "@/components/shell/SkipLink";
import { ButtonLink } from "@/components/ui/ButtonLink";

function Section({ id, children, tone = "canvas" }: { id?: string; children: React.ReactNode; tone?: "canvas" | "surface" }) {
  return (
    <section id={id} className={tone === "surface" ? "border-y border-line bg-surface" : ""}>
      <div className="mx-auto max-w-landing px-4 py-16 sm:px-6 md:py-20">{children}</div>
    </section>
  );
}

const STEPS = [
  { title: "Choose your research office", body: "Pick an office whose signed roster lists its authorized recipients. Their encryption keys are checked on QoreChain before anything is sealed.", art: <OfficeSchematic /> },
  { title: "Encrypt and submit on your device", body: "The form and attachments become one package, encrypted in your browser to those recipients. The service only stores the envelope.", art: <SealSchematic /> },
  { title: "Receive an acknowledgement for that version.", body: "A reviewer opens the exact version, checks its integrity and signs a receipt for that digest. A later revision needs its own acknowledgement.", art: <AckSchematic /> },
];

export default function LandingPage(): ReactElement {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="flex-1">
        <Section>
          <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="space-y-6">
              <p className="text-sm font-semibold text-primary">For researchers and technology-transfer offices</p>
              <h1 className="text-4xl font-semibold tracking-tight text-ink sm:text-5xl">Submit your invention before you publish.</h1>
              <p className="max-w-xl text-lg text-muted">
                Send unpublished designs, findings and supporting files to an authorized research office. Unveil encrypts them on your device and records a verifiable receipt for each submitted version.
              </p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/connect" size="lg" icon={<FileLock2 aria-hidden />}>Start a disclosure</ButtonLink>
                <ButtonLink href="/verify" size="lg" variant="secondary" icon={<BadgeCheck aria-hidden />}>Verify a receipt</ButtonLink>
              </div>
              <Link href="#offices" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline">
                For research offices <ArrowRight aria-hidden className="size-4" />
              </Link>
              <p className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-ink">
                <FlaskConical aria-hidden className="size-4 shrink-0 text-warning" />
                Diana testnet demonstration. Do not upload confidential research.
              </p>
            </div>
            <div aria-hidden className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <p className="font-mono text-xs text-muted">UNV-3F9A21C04B</p>
              <p className="mt-1 text-lg font-semibold">Confidential invention disclosure</p>
              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-line pb-3"><dt className="text-muted">Recipients</dt><dd>Intake officer, reviewer</dd></div>
                <div className="flex justify-between gap-4 border-b border-line pb-3"><dt className="text-muted">Encryption</dt><dd>ML-KEM-1024 + X25519</dd></div>
                <div className="flex justify-between gap-4 border-b border-line pb-3"><dt className="text-muted">Version 1</dt><dd className="text-success">Acknowledged</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-muted">Version 2</dt><dd className="text-info">Awaiting acknowledgement</dd></div>
              </dl>
              <p className="mt-5 text-xs text-muted">Illustration of the disclosure workspace layout.</p>
            </div>
          </div>
        </Section>

        <Section tone="surface">
          <div className="grid gap-10 md:grid-cols-2 md:items-center">
            <div className="space-y-4">
              <h2 className="text-3xl font-semibold tracking-tight">Keep the invention confidential. Keep the submission record clear.</h2>
              <p className="text-lg text-muted">A new attachment or revised design should not silently replace what an office already received. Unveil keeps submitted versions separate and shows precisely which one the reviewer acknowledged.</p>
            </div>
            <ol className="space-y-3" aria-label="Example version history">
              <li className="flex items-center justify-between gap-4 rounded-xl border border-line bg-canvas p-4">
                <div>
                  <p className="font-semibold tabular-nums">Version 1 · acknowledged</p>
                  <p className="font-mono text-xs text-muted">digest a41c…07de · receipt kept in history</p>
                </div>
                <BadgeCheck aria-hidden className="size-5 text-success" />
              </li>
              <li className="flex items-center justify-between gap-4 rounded-xl border border-primary/40 bg-primary-soft p-4">
                <div>
                  <p className="font-semibold tabular-nums">Version 2 · not yet acknowledged</p>
                  <p className="font-mono text-xs text-muted">digest 7f3e…c91a · new files, new digest</p>
                </div>
                <KeyRound aria-hidden className="size-5 text-primary" />
              </li>
              <li className="text-sm text-muted">Earlier acknowledgements do not cover later versions.</li>
            </ol>
          </div>
        </Section>

        <Section>
          <h2 className="text-3xl font-semibold tracking-tight">From invention to acknowledgement.</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-col rounded-2xl border border-line bg-surface p-6">
                <span className="text-sm font-semibold tabular-nums text-primary">Step {i + 1}</span>
                <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 flex-1 text-sm text-muted">{s.body}</p>
                <div className="mt-6">{s.art}</div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="offices" tone="surface">
          <h2 className="text-3xl font-semibold tracking-tight">One disclosure, two clear workspaces.</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-canvas p-6">
              <UserRound aria-hidden className="size-6 text-primary" />
              <h3 className="mt-3 text-xl font-semibold">Researchers</h3>
              <p className="mt-2 text-muted">Prepare the form, attach supporting files and respond to review.</p>
              <ButtonLink href="/connect?path=researcher" variant="secondary" className="mt-5">Researcher workspace</ButtonLink>
            </div>
            <div className="rounded-2xl border border-line bg-canvas p-6">
              <Building2 aria-hidden className="size-6 text-primary" />
              <h3 className="mt-3 text-xl font-semibold">Research offices</h3>
              <p className="mt-2 text-muted">Assign authorized reviewers, request revisions and acknowledge the exact submission.</p>
              <ButtonLink href="/connect?path=office" variant="secondary" className="mt-5">Office workspace</ButtonLink>
            </div>
          </div>
        </Section>

        <Section>
          <div className="grid gap-10 md:grid-cols-[1fr_1.2fr]">
            <div className="space-y-4">
              <h2 className="text-3xl font-semibold tracking-tight">The research stays off the public chain.</h2>
              <Link href="/security" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline">
                Read the security model <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
            <ul className="space-y-5">
              <li className="flex gap-3">
                <FileLock2 aria-hidden className="mt-1 size-5 shrink-0 text-primary" />
                <p><span className="font-semibold">Encrypted to registered keys.</span> Each recipient publishes an ML-KEM-1024 key in the QoreChain registry. Your browser combines it with X25519 through QoreSeal, so the envelope stays protected unless both schemes are broken.</p>
              </li>
              <li className="flex gap-3">
                <KeyRound aria-hidden className="mt-1 size-5 shrink-0 text-primary" />
                <p><span className="font-semibold">Keys bound to accounts.</span> A recipient card ties the encryption key to the account's registered ML-DSA-87 key and classical key. A substituted key fails the check and submission stops.</p>
              </li>
              <li className="flex gap-3">
                <ShieldCheck aria-hidden className="mt-1 size-5 shrink-0 text-primary" />
                <p><span className="font-semibold">Public commitments, private content.</span> Diana records a hybrid-signed commitment to each version and acknowledgement. Addresses, timing and fees are public; titles, files and comments are not.</p>
              </li>
              <li className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">
                QoreSeal 0.1.0 is a pre-1.0 draft awaiting external review. This is a testnet demonstration, not an audited system. A compromised browser, extension or recipient can still read what is shown on screen.
              </li>
            </ul>
          </div>
        </Section>

        <section className="bg-primary text-white">
          <div className="mx-auto flex max-w-landing flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
            <h2 className="text-3xl font-semibold tracking-tight">Have a disclosure to prepare?</h2>
            <div className="flex flex-wrap gap-3">
              <Link href="/connect" className="inline-flex min-h-11 items-center rounded-lg bg-white px-5 font-semibold text-primary hover:bg-primary-soft">Start a disclosure</Link>
              <Link href="/verify" className="inline-flex min-h-11 items-center rounded-lg border border-white/60 px-5 font-semibold text-white hover:bg-white/10">Verify a receipt</Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
