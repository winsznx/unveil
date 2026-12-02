"use client";

import { use } from "react";
import type { OfficeDetail } from "@unveil/client";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { TxLink } from "@/components/ui/TxLink";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

export default function OfficeProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { env } = useApp();
  const o = useLoad<OfficeDetail>(() => env.api.get(`/offices/${id}`), [env, id]);
  if (o.loading) return <LoadingBlock label="Loading office" />;
  if (o.error || !o.data) return <Alert tone="danger" title="Office authorization could not be verified. Do not submit.">{o.error}</Alert>;
  const office = o.data;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">{office.publicName}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="warning">Test office, self-attested. Not a verified institution.</Badge>
            {!office.active && <Badge tone="danger">This office is not accepting disclosures.</Badge>}
          </div>
        </div>
        {office.active && <ButtonLink href={`/app/disclosures/new?office=${office.id}`}>Submit a disclosure</ButtonLink>}
      </div>
      <Card title="Trust root" titleAs="h2" description="The office root account signed the office's name, contact and initial policy. Compare this fingerprint with one the office gives you through another channel.">
        <dl className="space-y-3 text-sm">
          <div><dt className="text-muted">Root account</dt><dd className="break-all font-mono text-xs">{office.rootAddress}</dd></div>
          <div><dt className="text-muted">Root anchor</dt><dd>{office.rootAnchor ? <TxLink hash={office.rootAnchor.txHash} /> : "Pending"}</dd></div>
          <div><dt className="text-muted">Public contact</dt><dd><a className="text-primary underline" href={office.publicContactUrl} target="_blank" rel="noopener noreferrer">{office.publicContactUrl}</a></dd></div>
        </dl>
      </Card>
      <Card title={`Signed roster, sequence ${office.roster?.sequence ?? ""}`} titleAs="h2" description="Recipients and roles at this roster version. Roles never grant decryption by themselves.">
        <p className="break-all font-mono text-xs text-muted">{office.rosterDigest}</p>
        {office.rosterAnchor && <TxLink hash={office.rosterAnchor.txHash} />}
        <ul className="mt-3 divide-y divide-line">
          {office.roster?.members.map((m) => (
            <li key={m.linkId} className="py-3 text-sm">
              <span className="font-medium">{m.displayName || "Member"}</span> <span className="text-muted">· {m.roles.join(", ")}</span>
              <span className="block break-all font-mono text-xs text-muted">{m.address}</span>
            </li>
          ))}
        </ul>
      </Card>
      {office.policy && (
        <Card title={`Policy, version ${office.policy.sequence}`} titleAs="h2">
          <p className="whitespace-pre-wrap text-sm">{office.policy.instructions || "No instructions provided."}</p>
          <p className="mt-2 text-xs text-muted">Intake roles: {office.policy.intakeRoles.join(", ")} · Retention {office.policy.retentionDays} days · {office.policy.questions.length} office questions</p>
          <p className="mt-1 break-all font-mono text-xs text-muted">{office.policyDigest}</p>
        </Card>
      )}
    </div>
  );
}
