"use client";

import { FileUp, Lock, Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { recipientOf } from "@qorechain/qoreseal";
import { submitVersion, uploadCiphertext, type RecipientsView } from "@unveil/client";
import { FileRejectedError, inspectFiles, sealDraft } from "@unveil/crypto";
import { currentSealKeys } from "@unveil/qorechain";
import { LIMITS, fromB64u, randomUuid, toB64u, type DisclosureForm, type Policy } from "@unveil/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field } from "@/components/ui/Field";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { Select } from "@/components/ui/Select";
import { Stepper } from "@/components/ui/Stepper";
import { Textarea } from "@/components/ui/Textarea";
import { TxLink } from "@/components/ui/TxLink";
import { errorMessage, useApp } from "@/lib/session";
import { emptyForm, validateForm, type EditorFile, type FieldError } from "./form-model";

const STEPS = [
  { id: "office", label: "Office" },
  { id: "invention", label: "Invention" },
  { id: "people", label: "People and funding" },
  { id: "public", label: "Public disclosure" },
  { id: "files", label: "Attachments" },
  { id: "seal", label: "Review and seal" },
];

export interface EditorProps {
  officeId: string;
  disclosureId: string | null;
  initialForm?: DisclosureForm;
  initialFiles?: EditorFile[];
  expectedLatestDigest: string | null;
  versionLabel: number;
  previous?: { form: DisclosureForm; files: { name: string; sha3: string }[] };
  draftId?: string;
  draftSeq?: number;
}

function Changed({ prev, now, label }: { prev: unknown; now: unknown; label: string }) {
  if (JSON.stringify(prev) === JSON.stringify(now)) return null;
  return <p className="text-xs font-medium text-warning">{label} changed from the previous version.</p>;
}

export function DisclosureEditor(props: EditorProps) {
  const { env, account, session } = useApp();
  const router = useRouter();
  const uid = useId();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<DisclosureForm>(props.initialForm ?? emptyForm());
  const [files, setFiles] = useState<EditorFile[]>(props.initialFiles ?? []);
  const [recipients, setRecipients] = useState<RecipientsView | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"seal" | "draft" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftId] = useState(props.draftId ?? randomUuid());
  const [draftSeq, setDraftSeq] = useState<number | null>(props.draftSeq ?? null);
  const [dirty, setDirty] = useState(false);
  const [done, setDone] = useState<{ txHash: string | null; version: number } | null>(null);
  const linkId = session?.link?.id;

  useEffect(() => {
    void env.api.get<RecipientsView>(`/offices/${props.officeId}/recipients`).then(
      (r) => {
        setRecipients(r);
        const required = r.recipients.filter((x) => r.policy.intakeRoles.some((role) => x.roles.includes(role)) || x.recovery).map((x) => x.linkId);
        setSelected(new Set(required));
      },
      (err) => setError(errorMessage(err)),
    );
  }, [env, props.officeId]);

  useEffect(() => {
    if (!dirty || done) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, done]);

  const policy: Policy | undefined = recipients?.policy;
  const requiredQuestions = useMemo(() => policy?.questions.filter((q) => q.required).map((q) => q.id) ?? [], [policy]);
  const update = (patch: Partial<DisclosureForm>) => {
    setDirty(true);
    setForm((f) => ({ ...f, ...patch }));
  };
  const fieldError = (id: string) => errors.find((e) => e.fieldId === id)?.message;
  const missingKeys = recipients?.recipients.filter((r) => selected.has(r.linkId) && !r.card) ?? [];
  const totalBytes = files.reduce((n, f) => n + f.bytes.length, 0);

  async function addFiles(list: FileList | null) {
    if (!list) return;
    setFileError(null);
    try {
      const incoming = await Promise.all([...list].map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      const checked = inspectFiles([...files.map((f) => ({ name: f.name, bytes: f.bytes })), ...incoming]);
      setFiles(checked.map((c, i) => ({ id: files[i]?.id ?? randomUuid(), name: c.name, bytes: c.bytes })));
      setDirty(true);
    } catch (err) {
      setFileError(err instanceof FileRejectedError ? err.message : errorMessage(err));
    }
  }

  async function saveDraft() {
    if (!account) return;
    setBusy("draft");
    setError(null);
    try {
      const draft = { schema: "unveil-draft/1", officeId: props.officeId, disclosureId: props.disclosureId, form, files: files.map((f) => ({ id: f.id, name: f.name, data: toB64u(f.bytes) })) };
      const envelope = sealDraft(draft, { recipient: recipientOf(currentSealKeys(account)) }, { draftId, ownerAddress: account.address });
      const objectId = await uploadCiphertext(env, "draft", envelope, null);
      if (draftSeq === null) {
        await env.api.post("/drafts", { draftId, officeId: props.officeId, disclosureId: props.disclosureId, revisionOfVersionId: null, objectId });
        setDraftSeq(1);
      } else {
        const d = await env.api.patch<{ draftSeq: number }>(`/drafts/${draftId}`, { objectId, expectedDraftSeq: draftSeq });
        setDraftSeq(d.draftSeq);
      }
      setDirty(false);
      setStatus("Encrypted draft backed up to your account.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function seal() {
    if (!account || !linkId || !recipients) return;
    const errs = validateForm(form, requiredQuestions);
    setErrors(errs);
    if (errs.length) return;
    if (missingKeys.length) return setError("This recipient has not registered an encryption key. Ask the office to complete setup.");
    setBusy("seal");
    setError(null);
    try {
      let disclosureId = props.disclosureId;
      if (!disclosureId) disclosureId = (await env.api.post<{ id: string }>("/disclosures", { officeId: props.officeId })).id;
      const res = await submitVersion(
        env,
        account,
        linkId,
        {
          disclosureId,
          form,
          files: files.map((f) => ({ name: f.name, bytes: f.bytes })),
          recipientLinkIds: [linkId, ...[...selected].filter((x) => x !== linkId)],
          expectedLatestDigest: props.expectedLatestDigest,
          rosterDigest: recipients.rosterDigest,
          policyDigest: recipients.policyDigest,
        },
        setStatus,
      );
      if (res.operation.state === "finalized") {
        setStatus(`Version ${props.versionLabel} submitted. Awaiting institutional acknowledgement.`);
        setDone({ txHash: res.operation.txHash, version: props.versionLabel });
        setDirty(false);
        if (draftSeq !== null) await env.api.del(`/drafts/${draftId}`).catch(() => undefined);
        router.push(`/app/disclosures/${disclosureId}`);
      } else if (res.operation.state === "pending" || res.operation.state === "broadcast_unknown") {
        setStatus("Transaction sent. Waiting for confirmation on Diana.");
        router.push(`/app/disclosures/${disclosureId}`);
      } else {
        throw new Error(`Submission ${res.operation.state}: ${res.operation.lastError ?? "see disclosure history"}`);
      }
    } catch (err) {
      setError(errorMessage(err));
      setStatus("");
    } finally {
      setBusy(null);
    }
  }

  const prev = props.previous;
  return (
    <div className="space-y-6">
      <Stepper steps={STEPS} current={step} onStepSelect={(i) => setStep(i)} label="Disclosure steps" />
      {errors.length > 0 && <FormErrorSummary errors={errors.map((e) => ({ fieldId: e.fieldId, message: e.message }))} />}
      {step === 0 && recipients && (
        <Card title="Research office" titleAs="h2" description="Your disclosure is encrypted to the authorized recipients in this office's signed roster.">
          <p className="text-sm text-muted">Policy and roster digests</p>
          <p className="break-all font-mono text-xs">{recipients.policyDigest}</p>
          <p className="break-all font-mono text-xs">{recipients.rosterDigest}</p>
          {policy?.instructions && <p className="mt-3 whitespace-pre-wrap text-sm">{policy.instructions}</p>}
        </Card>
      )}
      {step === 1 && (
        <Card title="Invention" titleAs="h2">
          <div className="space-y-4">
            <Field id="f-title" label="Invention title" required error={fieldError("f-title")}>
              {(c) => <Input {...c} value={form.title} maxLength={200} onChange={(e) => update({ title: e.target.value })} />}
            </Field>
            {prev && <Changed prev={prev.form.title} now={form.title} label="Title" />}
            <Field id="f-summary" label="Short summary" required help="Plain text, 20 to 2000 characters." error={fieldError("f-summary")}>
              {(c) => <Textarea {...c} rows={3} value={form.summary} maxLength={2000} onChange={(e) => update({ summary: e.target.value })} />}
            </Field>
            {prev && <Changed prev={prev.form.summary} now={form.summary} label="Summary" />}
            <Field id="f-details" label="Technical description" required help="Explain the problem, what is new, how it works and the results so far." error={fieldError("f-details")}>
              {(c) => <Textarea {...c} rows={10} value={form.details} maxLength={20000} onChange={(e) => update({ details: e.target.value })} />}
            </Field>
            {prev && <Changed prev={prev.form.details} now={form.details} label="Technical description" />}
            <Field id="f-stage" label="Research stage" required>
              {(c) => (
                <Select {...c} value={form.stage} onChange={(e) => update({ stage: e.target.value as DisclosureForm["stage"] })} options={[{ value: "idea", label: "Idea" }, { value: "prototype", label: "Prototype" }, { value: "validated", label: "Validated" }, { value: "other", label: "Other" }]} />
              )}
            </Field>
            <Field id="f-applications" label="Applications" optional>
              {(c) => <Textarea {...c} rows={3} value={form.applications} maxLength={10000} onChange={(e) => update({ applications: e.target.value })} />}
            </Field>
            <Field id="f-priorArt" label="Known prior art" optional>
              {(c) => <Textarea {...c} rows={3} value={form.priorArt} maxLength={10000} onChange={(e) => update({ priorArt: e.target.value })} />}
            </Field>
            <Field id="f-references" label="Reference links" optional help="One HTTPS link per line. Unveil never fetches them." error={fieldError("f-references")}>
              {(c) => <Textarea {...c} rows={2} value={form.references.join("\n")} onChange={(e) => update({ references: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 20) })} />}
            </Field>
            {policy?.questions.map((q) => (
              <Field key={q.id} id={`f-q-${q.id}`} label={q.label} help={q.help || undefined} required={q.required} optional={!q.required} error={fieldError(`f-q-${q.id}`)}>
                {(c) =>
                  q.type === "boolean" ? (
                    <Select {...c} value={String(form.otherFields[q.id] ?? "")} onChange={(e) => update({ otherFields: { ...form.otherFields, [q.id]: e.target.value === "true" } })} placeholder="Select" options={[{ value: "true", label: "Yes" }, { value: "false", label: "No" }]} />
                  ) : q.type === "enum" ? (
                    <Select {...c} value={String(form.otherFields[q.id] ?? "")} onChange={(e) => update({ otherFields: { ...form.otherFields, [q.id]: e.target.value } })} placeholder="Select" options={q.options.map((o) => ({ value: o, label: o }))} />
                  ) : q.type === "textarea" ? (
                    <Textarea {...c} rows={3} value={String(form.otherFields[q.id] ?? "")} onChange={(e) => update({ otherFields: { ...form.otherFields, [q.id]: e.target.value } })} />
                  ) : (
                    <Input {...c} type={q.type === "date" ? "date" : "text"} value={String(form.otherFields[q.id] ?? "")} onChange={(e) => update({ otherFields: { ...form.otherFields, [q.id]: e.target.value } })} />
                  )
                }
              </Field>
            ))}
          </div>
        </Card>
      )}
      {step === 2 && (
        <Card title="People and funding" titleAs="h2" description="Listing someone as a contributor is not a legal determination of inventorship.">
          <div className="space-y-6" id="f-contributors" tabIndex={-1}>
            {fieldError("f-contributors") && <Alert tone="danger">{fieldError("f-contributors")}</Alert>}
            {form.contributors.map((c, i) => (
              <fieldset key={c.id} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-2">
                <legend className="px-1 text-sm font-medium">Contributor {i + 1}</legend>
                <Field id={`${uid}-cn-${c.id}`} label="Name" required>
                  {(p) => <Input {...p} value={c.name} maxLength={150} onChange={(e) => update({ contributors: form.contributors.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)) })} />}
                </Field>
                <Field id={`${uid}-ca-${c.id}`} label="Affiliation" optional>
                  {(p) => <Input {...p} value={c.affiliation} maxLength={200} onChange={(e) => update({ contributors: form.contributors.map((x) => (x.id === c.id ? { ...x, affiliation: e.target.value } : x)) })} />}
                </Field>
                <Field id={`${uid}-ce-${c.id}`} label="Email" optional>
                  {(p) => <Input {...p} type="email" value={c.email} maxLength={254} onChange={(e) => update({ contributors: form.contributors.map((x) => (x.id === c.id ? { ...x, email: e.target.value } : x)) })} />}
                </Field>
                <Field id={`${uid}-cr-${c.id}`} label="Contribution" optional>
                  {(p) => <Input {...p} value={c.contribution} maxLength={2000} onChange={(e) => update({ contributors: form.contributors.map((x) => (x.id === c.id ? { ...x, contribution: e.target.value } : x)) })} />}
                </Field>
                {form.contributors.length > 1 && (
                  <div className="sm:col-span-2">
                    <Button variant="ghost" size="sm" icon={<Trash2 aria-hidden />} onClick={() => update({ contributors: form.contributors.filter((x) => x.id !== c.id) })}>
                      Remove contributor {i + 1}
                    </Button>
                  </div>
                )}
              </fieldset>
            ))}
            {form.contributors.length < 20 && (
              <Button variant="secondary" size="sm" icon={<Plus aria-hidden />} onClick={() => update({ contributors: [...form.contributors, { id: randomUuid(), name: "", affiliation: "", contribution: "", email: "", accountAddress: "" }] })}>
                Add contributor
              </Button>
            )}
            <Field id="f-fundingStatus" label="Funding" required error={fieldError("f-funding")}>
              {(c) => (
                <Select {...c} value={form.fundingStatus} onChange={(e) => update({ fundingStatus: e.target.value as DisclosureForm["fundingStatus"] })} options={[{ value: "none", label: "No external funding" }, { value: "present", label: "Externally funded" }, { value: "unknown", label: "Not sure" }]} />
              )}
            </Field>
            {form.fundingStatus === "present" && (
              <div className="space-y-3" id="f-funding">
                {form.funding.map((f, i) => (
                  <fieldset key={f.id} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-2">
                    <legend className="px-1 text-sm font-medium">Funding source {i + 1}</legend>
                    <Field id={`${uid}-fo-${f.id}`} label="Organisation" required>
                      {(p) => <Input {...p} value={f.organisation} onChange={(e) => update({ funding: form.funding.map((x) => (x.id === f.id ? { ...x, organisation: e.target.value } : x)) })} />}
                    </Field>
                    <Field id={`${uid}-fg-${f.id}`} label="Grant or contract ID" optional>
                      {(p) => <Input {...p} value={f.grantId} onChange={(e) => update({ funding: form.funding.map((x) => (x.id === f.id ? { ...x, grantId: e.target.value } : x)) })} />}
                    </Field>
                    <Field id={`${uid}-fb-${f.id}`} label="Restrictions and disclosure obligations" optional className="sm:col-span-2">
                      {(p) => <Textarea {...p} rows={2} value={f.obligations} onChange={(e) => update({ funding: form.funding.map((x) => (x.id === f.id ? { ...x, obligations: e.target.value } : x)) })} />}
                    </Field>
                  </fieldset>
                ))}
                <Button variant="secondary" size="sm" icon={<Plus aria-hidden />} onClick={() => update({ funding: [...form.funding, { id: randomUuid(), organisation: "", project: "", grantId: "", obligations: "" }] })}>
                  Add funding source
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}
      {step === 3 && (
        <Card title="Public disclosure" titleAs="h2" description="Publishing before filing can affect patent rights in many jurisdictions. Unveil does not give patentability advice.">
          <div className="space-y-4">
            <Field id="f-publicDisclosureStatus" label="Has this been or will it be disclosed publicly?" required error={fieldError("f-publicDisclosures")}>
              {(c) => (
                <Select {...c} value={form.publicDisclosureStatus} onChange={(e) => update({ publicDisclosureStatus: e.target.value as DisclosureForm["publicDisclosureStatus"] })} options={[{ value: "none", label: "No public disclosure" }, { value: "planned", label: "A disclosure is planned" }, { value: "already_disclosed", label: "Already disclosed" }, { value: "unknown", label: "Not sure" }]} />
              )}
            </Field>
            {(form.publicDisclosureStatus === "planned" || form.publicDisclosureStatus === "already_disclosed") && (
              <div className="space-y-3">
                {form.publicDisclosures.map((p, i) => (
                  <fieldset key={p.id} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-3">
                    <legend className="px-1 text-sm font-medium">Disclosure {i + 1}</legend>
                    <Field id={`${uid}-pd-${p.id}`} label="Date" help="YYYY-MM or YYYY-MM-DD" required>
                      {(c) => <Input {...c} value={p.date} placeholder="2027-03" onChange={(e) => update({ publicDisclosures: form.publicDisclosures.map((x) => (x.id === p.id ? { ...x, date: e.target.value } : x)) })} />}
                    </Field>
                    <Field id={`${uid}-pk-${p.id}`} label="Type" required>
                      {(c) => (
                        <Select {...c} value={p.kind} onChange={(e) => update({ publicDisclosures: form.publicDisclosures.map((x) => (x.id === p.id ? { ...x, kind: e.target.value as typeof p.kind } : x)) })} options={["publication", "thesis", "conference", "demo", "other"].map((v) => ({ value: v, label: v[0]?.toUpperCase() + v.slice(1) }))} />
                      )}
                    </Field>
                    <Field id={`${uid}-pv-${p.id}`} label="Venue or reference" required>
                      {(c) => <Input {...c} value={p.venue} onChange={(e) => update({ publicDisclosures: form.publicDisclosures.map((x) => (x.id === p.id ? { ...x, venue: e.target.value } : x)) })} />}
                    </Field>
                  </fieldset>
                ))}
                <Button variant="secondary" size="sm" icon={<Plus aria-hidden />} onClick={() => update({ publicDisclosures: [...form.publicDisclosures, { id: randomUuid(), date: "", kind: "publication", venue: "", notes: "" }] })}>
                  Add public disclosure
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}
      {step === 4 && (
        <Card title="Attachments" titleAs="h2" description={`Up to ${LIMITS.maxFiles} files, 20 MiB each and 40 MiB in total. PDF, PNG, JPEG, TXT, CSV and DOCX. Files are checked on this device and only leave it encrypted.`}>
          <div className="space-y-4">
            <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-line bg-sunken p-6 text-center hover:border-primary">
              <FileUp aria-hidden className="size-6 text-muted" />
              <span className="font-medium">Choose files</span>
              <input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.docx" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
            </label>
            {fileError && <Alert tone="danger">{fileError}</Alert>}
            <ul className="divide-y divide-line rounded-lg border border-line">
              {files.length === 0 && <li className="p-4 text-sm text-muted">No attachments yet.</li>}
              {files.map((f) => (
                <li key={f.id} className="flex items-center gap-3 p-3">
                  <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                  <span className="text-xs tabular-nums text-muted">{(f.bytes.length / 1024).toFixed(1)} KiB</span>
                  <Button variant="ghost" size="sm" onClick={() => { setFiles(files.filter((x) => x.id !== f.id)); setDirty(true); }}>
                    Remove <span className="sr-only">{f.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-xs tabular-nums text-muted">{(totalBytes / 1048576).toFixed(2)} MiB of 40 MiB</p>
            {prev && <Changed prev={prev.files.map((f) => f.name).sort()} now={files.map((f) => f.name).sort()} label="Attachment list" />}
          </div>
        </Card>
      )}
      {step === 5 && recipients && (
        <Card title={`Review and seal version ${props.versionLabel}`} titleAs="h2">
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium">Recipients</p>
              <p className="text-sm text-muted">Only these accounts can open this version. Removing someone later cannot recall what they already opened.</p>
              <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                <li className="flex flex-wrap items-center gap-2 p-3 text-sm">
                  <span className="font-medium">You</span>
                  <span className="truncate font-mono text-xs text-muted">{account?.address}</span>
                </li>
                {recipients.recipients.map((r) => (
                  <li key={r.linkId} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                    <span className="font-medium">{r.displayName || "Office recipient"}</span>
                    <span className="text-xs text-muted">{r.roles.join(", ")}{r.recovery ? ", disclosed recovery recipient" : ""}</span>
                    <span className="w-full truncate font-mono text-xs text-muted">{r.address}</span>
                    {!r.card && <span className="text-xs font-medium text-danger">This recipient has not registered an encryption key.</span>}
                  </li>
                ))}
              </ul>
            </div>
            <div id="f-consent" tabIndex={-1} className="space-y-3">
              <Checkbox id={`${uid}-c1`} label="I reviewed the recipients above." checked={form.consent.recipientsReviewed} onChange={(e) => update({ consent: { ...form.consent, recipientsReviewed: e.target.checked as true } })} />
              <Checkbox id={`${uid}-c2`} label="I read the office's instructions and policy." checked={form.consent.policyRead} onChange={(e) => update({ consent: { ...form.consent, policyRead: e.target.checked as true } })} />
              <Checkbox id={`${uid}-c3`} label="I am submitting this material for confidential review and have the authority to share it." description="This is not an assignment of rights." checked={form.consent.authorityToShare} onChange={(e) => update({ consent: { ...form.consent, authorityToShare: e.target.checked as true } })} error={fieldError("f-consent")} />
            </div>
            <Alert tone="warning" title="Diana testnet. Use public or synthetic sample material only.">
              Do not upload confidential research to this demonstration.
            </Alert>
            {props.versionLabel > 1 && <Alert tone="info">Version {props.versionLabel} is a new submission. Earlier acknowledgements do not cover it.</Alert>}
          </div>
        </Card>
      )}
      <LiveRegion message={status} visible />
      {error && <Alert tone="danger" title="Your disclosure was not submitted.">{error}</Alert>}
      {done?.txHash && <TxLink hash={done.txHash} />}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
        <Button variant="secondary" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Previous</Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>Next</Button>
        ) : (
          <Button icon={<Lock aria-hidden />} loading={busy === "seal"} loadingLabel="Encrypting and submitting" disabled={!recipients || !account} onClick={() => void seal()}>
            Encrypt and submit version {props.versionLabel}
          </Button>
        )}
        <Button variant="ghost" icon={<Save aria-hidden />} loading={busy === "draft"} loadingLabel="Saving" onClick={() => void saveDraft()}>
          Save encrypted draft
        </Button>
        {dirty && <span className="text-xs text-muted">Changes are not yet submitted.</span>}
      </div>
    </div>
  );
}

export function decodeDraftFiles(files: { id: string; name: string; data: string }[]): EditorFile[] {
  return files.map((f) => ({ id: f.id, name: f.name, bytes: fromB64u(f.data) }));
}
