"use client";

import { Plus, Trash2 } from "lucide-react";
import { use, useEffect, useId, useState } from "react";
import { publishRoster, type OfficeDetail } from "@unveil/client";
import type { Policy } from "@unveil/shared";
import { UnlockGate } from "@/components/app/UnlockGate";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { Select } from "@/components/ui/Select";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

type Draft = Omit<Policy, "sequence" | "previousPolicyDigest" | "officeId" | "schema">;

export default function OfficeSettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = use(params);
  const { env, account, session } = useApp();
  const uid = useId();
  const act = useAction();
  const office = useLoad<OfficeDetail>(() => env.api.get(`/offices/${org}`), [env, org]);
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (office.data?.policy && !draft) {
      const { sequence: _s, previousPolicyDigest: _p, officeId: _o, schema: _x, ...rest } = office.data.policy;
      setDraft(rest);
    }
  }, [office.data, draft]);
  if (office.loading || !draft) return <LoadingBlock label="Loading settings" />;
  if (office.error || !office.data?.roster) return <Alert tone="danger">{office.error}</Alert>;
  const roster = office.data.roster;
  const upd = (p: Partial<Draft>) => setDraft({ ...draft, ...p });

  return (
    <div className="mx-auto max-w-form space-y-6">
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Office settings</h1>
        <p className="text-muted">Changes require an administrator signature and publish a new policy version with a new signed roster. Submitted disclosures keep the policy they were made under.</p>
      </div>
      <UnlockGate reason="Unlock to sign the policy change.">
        <Card title={`Policy version ${office.data.policy?.sequence}`} titleAs="h2">
          <div className="space-y-4">
            <Checkbox id={`${uid}-accept`} label="Accepting disclosures" description="Turn off to deactivate intake. Existing receipts stay verifiable." checked={draft.acceptingDisclosures} onChange={(e) => upd({ acceptingDisclosures: e.target.checked })} />
            <Field id={`${uid}-instr`} label="Instructions for researchers">
              {(c) => <Textarea {...c} rows={4} maxLength={5000} value={draft.instructions} onChange={(e) => upd({ instructions: e.target.value })} />}
            </Field>
            <Field id={`${uid}-ret`} label="Retention for demo ciphertext (days)">
              {(c) => <Input {...c} type="number" min={1} max={3650} value={draft.retentionDays} onChange={(e) => upd({ retentionDays: Math.max(1, Number(e.target.value) || 1) })} />}
            </Field>
            <Field id={`${uid}-rec`} label="Recovery recipient" optional help="A separately enrolled member who is added to every future submission and named on the researcher's consent screen.">
              {(c) => (
                <Select {...c} value={draft.recoveryLinkIds[0] ?? ""} onChange={(e) => upd({ recoveryLinkIds: e.target.value ? [e.target.value] : [] })} placeholder="None" options={roster.members.filter((m) => m.roles.includes("recovery")).map((m) => ({ value: m.linkId, label: m.displayName || m.address }))} />
              )}
            </Field>
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">Office questions</legend>
              {draft.questions.map((q, i) => (
                <div key={q.id} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
                  <Field id={`${uid}-q${i}`} label={`Question ${i + 1}`}>
                    {(c) => <Input {...c} value={q.label} maxLength={200} onChange={(e) => upd({ questions: draft.questions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />}
                  </Field>
                  <Field id={`${uid}-qt${i}`} label="Answer type">
                    {(c) => <Select {...c} value={q.type} onChange={(e) => upd({ questions: draft.questions.map((x, j) => (j === i ? { ...x, type: e.target.value as typeof q.type } : x)) })} options={[{ value: "text", label: "Short text" }, { value: "textarea", label: "Long text" }, { value: "date", label: "Date" }, { value: "boolean", label: "Yes or no" }]} />}
                  </Field>
                  <Button variant="ghost" size="sm" icon={<Trash2 aria-hidden />} onClick={() => upd({ questions: draft.questions.filter((_, j) => j !== i) })}>Remove</Button>
                  <Checkbox id={`${uid}-qr${i}`} label="Required" checked={q.required} onChange={(e) => upd({ questions: draft.questions.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)) })} />
                </div>
              ))}
              {draft.questions.length < 30 && (
                <Button variant="secondary" size="sm" icon={<Plus aria-hidden />} onClick={() => upd({ questions: [...draft.questions, { id: `q_${draft.questions.length + 1}_${Date.now().toString(36)}`, label: "", help: "", type: "text", required: false, options: [] }] })}>
                  Add question
                </Button>
              )}
            </fieldset>
            <Button
              loading={act.busy}
              loadingLabel="Signing and anchoring"
              disabled={!account || draft.questions.some((q) => !q.label.trim())}
              onClick={() =>
                void act.run(async (p) => {
                  const op = await publishRoster(env, account!, session!.link!.id, org, ({ roster: r }) => ({ members: r.members, policy: draft }), p);
                  if (op.state !== "finalized") throw new Error(`Policy ${op.state}: ${op.lastError ?? ""}`);
                  setDraft(null);
                  await office.reload();
                })
              }
            >
              Sign and publish policy
            </Button>
            <LiveRegion message={act.status} visible />
            {act.error && <Alert tone="danger">{act.error}</Alert>}
          </div>
        </Card>
      </UnlockGate>
    </div>
  );
}
