"use client";

import { ShieldCheck } from "lucide-react";
import { useId, useState } from "react";
import { verifyReceipt, type VerificationResult } from "@unveil/receipts";
import { DEFAULT_REST, DEFAULT_SECONDARY_REST } from "@unveil/shared";
import { PublicPage } from "@/components/shell/PublicPage";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { StatusBadge, type Status } from "@/components/ui/StatusBadge";

const FIELDS: { key: keyof VerificationResult; label: string; help: string }[] = [
  { key: "schemaValid", label: "Receipt format", help: "Strict schema, canonical records and no duplicate keys." },
  { key: "submissionSignature", label: "Submission signature", help: "Researcher's ML-DSA-87 and classical signatures over the exact submission statement." },
  { key: "submissionChain", label: "Submission on Diana", help: "Committed, successful, hybrid-signed transaction carrying the exact commitment." },
  { key: "reviewerSignature", label: "Acknowledgement signature", help: "Reviewer's hybrid signature over the acknowledgement of this exact version." },
  { key: "reviewerChain", label: "Acknowledgement on Diana", help: "Committed transaction from the reviewer's account carrying the acknowledgement commitment." },
  { key: "accountBinding", label: "Account binding", help: "Each signer's encryption account is linked to a QoreX identity with two anchored signatures." },
  { key: "authorityAtEvent", label: "Office authority", help: "The signed roster chain authorized the reviewer when they acknowledged." },
  { key: "contentMatch", label: "Content match", help: "Your local package or envelope matches the committed digests. Nothing is uploaded." },
];

export default function VerifyPage() {
  const id = useId();
  const [receipt, setReceipt] = useState<File | null>(null);
  const [pkg, setPkg] = useState<File | null>(null);
  const [env, setEnv] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);

  return (
    <PublicPage width="form">
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">Verify a receipt</h1>
          <p className="text-muted">
            Checks an Unveil receipt in this browser against the Diana testnet. No login is needed and no file leaves your device: the page reads public transactions and keys directly from QoreChain nodes.
          </p>
        </div>
        <Card title="Select files" titleAs="h2">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!receipt) return setError("Select a receipt to begin.");
              setBusy(true);
              setError(null);
              setResult(null);
              setStatus("Checking the transaction on Diana.");
              try {
                const res = await verifyReceipt({
                  receiptText: await receipt.text(),
                  packageBytes: pkg ? new Uint8Array(await pkg.arrayBuffer()) : undefined,
                  envelopeBytes: env ? new Uint8Array(await env.arrayBuffer()) : undefined,
                  rest: DEFAULT_REST,
                  secondaryRest: DEFAULT_SECONDARY_REST,
                });
                setResult(res);
                setStatus(res.overall === "valid" ? "Signature and chain evidence verified." : res.overall === "invalid" ? "Verification failed." : "Verification incomplete.");
              } catch (err) {
                setError((err as Error).message);
                setStatus("");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field id={`${id}-r`} label="Receipt JSON" required>
              {(c) => <Input {...c} type="file" accept=".json,application/json" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />}
            </Field>
            <Field id={`${id}-p`} label="Disclosure package" optional help="The disclosure.zip from a disclosure export. Compared on this device.">
              {(c) => <Input {...c} type="file" accept=".zip" onChange={(e) => setPkg(e.target.files?.[0] ?? null)} />}
            </Field>
            <Field id={`${id}-e`} label="Encrypted envelope" optional help="Compared by hash without decrypting.">
              {(c) => <Input {...c} type="file" onChange={(e) => setEnv(e.target.files?.[0] ?? null)} />}
            </Field>
            <Button type="submit" icon={<ShieldCheck aria-hidden />} loading={busy} loadingLabel="Checking">Verify receipt</Button>
          </form>
          <LiveRegion message={status} visible />
          {error && <Alert tone="danger" title="The receipt could not be read.">{error}</Alert>}
        </Card>
        {result && (
          <Card
            title={result.overall === "valid" ? "Signature and chain evidence verified." : result.overall === "invalid" ? "The receipt, signature or transaction does not match. Verification failed." : "Verification could not finish. No valid result has been claimed."}
            titleAs="h2"
            actions={<StatusBadge status={result.overall as Status} />}
          >
            <ul className="divide-y divide-line">
              {FIELDS.map((f) => (
                <li key={f.key} className="flex flex-wrap items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{f.label}</p>
                    <p className="text-xs text-muted">{f.help}</p>
                  </div>
                  {result[f.key] === "not_applicable" ? <StatusBadge status="not_checked" label="Not applicable" /> : <StatusBadge status={result[f.key] as Status} />}
                </li>
              ))}
              <li className="flex flex-wrap items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Institution identity</p>
                  <p className="text-xs text-muted">The office is self-attested. Cryptography proves the roster, not that it is a real institution.</p>
                </div>
                <span className="text-sm">{result.institutionIdentity === "demo" ? "Test office" : "Self-attested"}</span>
              </li>
              <li className="py-3 text-sm text-muted">A single receipt cannot show whether a newer version exists. Latest status: not checked.</li>
            </ul>
            {result.contentMatch === "not_checked" && <p className="mt-2 text-sm text-muted">No document selected. Content match has not been checked.</p>}
            {result.contentMatch === "valid" && <p className="mt-2 text-sm text-success">File matches the acknowledged disclosure.</p>}
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium">Details</summary>
              <ul className="mt-2 space-y-1 text-xs">
                {result.messages.map((m, i) => (
                  <li key={i} className={m.level === "error" ? "text-danger" : m.level === "warn" ? "text-warning" : "text-muted"}>{m.text}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Checked at {result.checkedAt} via {result.sources.join(", ")}</p>
            </details>
          </Card>
        )}
      </div>
    </PublicPage>
  );
}
