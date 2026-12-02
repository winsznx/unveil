"use client";

import { Download, ShieldCheck } from "lucide-react";
import type { OpenedPackage } from "@unveil/crypto";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { downloadBytes } from "@/lib/vault-store";

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[12rem_1fr]">
      <dt className="text-sm font-medium text-muted">{label}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm text-ink">{value}</dd>
    </div>
  );
}

/** Rendered only after the manifest digest and every file digest matched the committed version. */
export function OpenedView({ opened }: { opened: OpenedPackage }) {
  const f = opened.manifest.form;
  return (
    <div className="space-y-4">
      <Alert tone="success" title="Integrity verified">
        <p className="flex items-center gap-2"><ShieldCheck aria-hidden className="size-4" />The decrypted manifest and every attachment match version digest <span className="font-mono text-xs">{opened.versionDigest.slice(0, 16)}</span>.</p>
      </Alert>
      <h3 className="text-xl font-semibold">{f.title}</h3>
      <dl>
        <Row label="Short summary" value={f.summary} />
        <Row label="Technical description" value={f.details} />
        <Row label="Research stage" value={f.stage} />
        <Row label="Applications" value={f.applications} />
        <Row label="Known prior art" value={f.priorArt} />
        <Row label="References" value={f.references.join("\n")} />
        <Row label="Contributors" value={f.contributors.map((c) => `${c.name}${c.affiliation ? `, ${c.affiliation}` : ""}${c.contribution ? `: ${c.contribution}` : ""}`).join("\n")} />
        <Row label="Funding" value={f.fundingStatus === "present" ? f.funding.map((x) => `${x.organisation}${x.grantId ? ` (${x.grantId})` : ""}${x.obligations ? `: ${x.obligations}` : ""}`).join("\n") : f.fundingStatus} />
        <Row label="Public disclosure" value={f.publicDisclosures.length ? f.publicDisclosures.map((p) => `${p.date} ${p.kind}: ${p.venue}`).join("\n") : f.publicDisclosureStatus} />
        {Object.entries(f.otherFields).map(([k, v]) => <Row key={k} label={k} value={String(v)} />)}
      </dl>
      <div>
        <h4 className="text-sm font-semibold">Attachments</h4>
        <p className="text-xs text-muted">Downloaded files are not opened automatically. Scan them with your own tools before opening.</p>
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
          {opened.manifest.files.length === 0 && <li className="p-3 text-sm text-muted">No attachments.</li>}
          {opened.manifest.files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
              <span className="text-xs tabular-nums text-muted">{(file.size / 1024).toFixed(1)} KiB</span>
              <Button size="sm" variant="secondary" icon={<Download aria-hidden />} onClick={() => downloadBytes(file.name, opened.files.get(file.id) as Uint8Array, "application/octet-stream")}>
                Download <span className="sr-only">{file.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
