"use client";

import { useId, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CopyField } from "@/components/ui/CopyField";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

export default function ProfilePage() {
  const { env, signOut } = useApp();
  const uid = useId();
  const act = useAction();
  const me = useLoad<{ qorexAddress: string; displayName: string | null; link: { dedicatedAddress: string; status: string } | null; activeSessions: number }>(() => env.api.get("/me"), [env]);
  const offices = useLoad<{ items: { officeId: string; publicName: string; roles: string[] }[] }>(() => env.api.get<{ items: { officeId: string; publicName: string; roles: string[] }[] }>("/me/offices"), [env]);
  const [name, setName] = useState<string | null>(null);
  if (!me.data) return null;
  return (
    <div className="mx-auto max-w-form space-y-6">
      <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Profile</h1>
      <Card title="Accounts" titleAs="h2">
        <div className="space-y-4">
          <CopyField label="QoreX account (sign-in)" value={me.data.qorexAddress} />
          {me.data.link ? <CopyField label={`Encryption account (${me.data.link.status})`} value={me.data.link.dedicatedAddress} /> : <Alert tone="warning">Account link could not be verified.</Alert>}
        </div>
      </Card>
      <Card title="Display name" titleAs="h2" description="Optional and public to offices you join.">
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); void act.run(async () => { await env.api.patch("/me", { displayName: name ?? me.data?.displayName ?? null }); await me.reload(); }); }}>
          <Field id={`${uid}-n`} label="Display name" className="flex-1">
            {(c) => <Input {...c} maxLength={120} value={name ?? me.data?.displayName ?? ""} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Button type="submit" loading={act.busy}>Save</Button>
        </form>
      </Card>
      <Card title="Connected offices" titleAs="h2">
        {offices.data?.items.length ? (
          <ul className="space-y-1 text-sm">{offices.data.items.map((o) => <li key={o.officeId}>{o.publicName} · {o.roles.join(", ")}</li>)}</ul>
        ) : (
          <p className="text-sm text-muted">You are not a member of any office.</p>
        )}
      </Card>
      <Card title="Session" titleAs="h2">
        <p className="text-sm text-muted">Active sessions: <span className="tabular-nums">{me.data.activeSessions}</span>. Sessions end after 30 minutes without activity or 12 hours.</p>
        <p className="mt-2 text-sm text-muted">To request an export or deletion of your account data, open an issue at the project repository. Chain commitments cannot be erased.</p>
        <Button className="mt-3" variant="secondary" onClick={() => void signOut()}>Sign out</Button>
      </Card>
    </div>
  );
}
