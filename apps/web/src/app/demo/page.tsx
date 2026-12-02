import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PublicPage } from "@/components/shell/PublicPage";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { TxLink } from "@/components/ui/TxLink";

export const metadata: Metadata = { title: "Demo and evidence" };

interface Evidence {
  generatedAt: string;
  passed: number;
  total: number;
  videoUrl?: string;
  cases: { id: string; title: string; observed: string; pass: boolean; ms: number; tx?: string[] }[];
}

async function loadEvidence(): Promise<Evidence | null> {
  try {
    return JSON.parse(await readFile(path.join(process.cwd(), "public", "evidence", "live-evidence.json"), "utf8")) as Evidence;
  } catch {
    return null;
  }
}

export default async function DemoPage() {
  const ev = await loadEvidence();
  return (
    <PublicPage width="form">
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">Demo and live evidence</h1>
          <p className="text-muted">A read-only record of real Diana transactions from the Unveil live test run, using synthetic sample material and test accounts. No signing keys are shared on this page.</p>
        </div>
        <section id="video" aria-labelledby="video-title">
          <Card title="Demo video" titleAs="h2">
            {ev?.videoUrl ? (
              <a className="text-primary underline" href={ev.videoUrl} target="_blank" rel="noopener noreferrer">Watch the demonstration</a>
            ) : (
              <p className="text-sm text-muted">The demo video link has not been published yet.</p>
            )}
          </Card>
        </section>
        {!ev && <Alert tone="info" title="Live evidence unavailable.">The live run has not been published to this deployment. No result is claimed.</Alert>}
        {ev && (
          <Card title={`${ev.passed} of ${ev.total} live cases passed`} titleAs="h2" description={`Run at ${ev.generatedAt}. Misses are listed, not hidden.`}>
            <ul className="divide-y divide-line">
              {ev.cases.map((c) => (
                <li key={c.id} className="space-y-1 py-3">
                  <p className="text-sm font-medium">
                    <span className={c.pass ? "text-success" : "text-danger"}>{c.pass ? "Passed" : "Failed"}</span> · {c.id} {c.title}
                  </p>
                  <p className="text-xs text-muted">{c.observed} · {c.ms} ms</p>
                  <div className="flex flex-wrap gap-3">{c.tx?.filter(Boolean).map((h) => <TxLink key={h} hash={h} />)}</div>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/connect">Try with your own test account</ButtonLink>
          <ButtonLink href="/verify" variant="secondary">Verify a receipt</ButtonLink>
        </div>
      </div>
    </PublicPage>
  );
}
