"use client";

import { Bell, FilePlus2, Inbox, KeyRound } from "lucide-react";
import Link from "next/link";
import type { DisclosureSummary } from "@unveil/client";
import { Invitations } from "@/components/app/Invitations";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { EVENT_LABEL, fmtTime, workflowStatus } from "@/lib/status";

interface Note {
  id: string;
  type: string;
  disclosureId: string;
  officeId: string;
  opaqueReference: string;
  readAt: string | null;
  createdAt: string;
}

export default function OverviewPage() {
  const { env, session, account } = useApp();
  const ready = session?.link?.status === "active";
  const mine = useLoad<{ items: DisclosureSummary[] }>(ready ? () => env.api.get("/disclosures?limit=10") : null, [env, ready]);
  const notes = useLoad<{ items: Note[] }>(() => env.api.get("/notifications"), [env]);
  const offices = useLoad<{ items: { officeId: string; publicName: string; roles: string[] }[]; pendingSetup: { officeId: string; publicName: string }[] }>(ready ? () => env.api.get("/me/offices") : null, [env, ready]);
  const awaiting = (mine.data?.items ?? []).filter((d) => d.workflowState === "awaiting_review" || d.workflowState === "in_review");
  const revisions = (mine.data?.items ?? []).filter((d) => d.workflowState === "revision_requested");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Overview</h1>
          <p className="text-muted">Your disclosures, office work and key status.</p>
        </div>
        {ready && <ButtonLink href="/app/disclosures/new" icon={<FilePlus2 aria-hidden />}>Start a disclosure</ButtonLink>}
      </div>
      {!ready && (
        <Alert tone="warning" title="Your encryption account is not ready.">
          <Link className="font-medium underline" href="/setup/account">Finish account setup</Link> to submit or review disclosures.
        </Alert>
      )}
      {ready && <Invitations />}
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Key status" titleAs="h2" padding="md" className="bg-[#f3f6f7]">
          <p className="flex items-center gap-2 text-sm"><KeyRound aria-hidden className="size-4 text-muted" />{account ? "Unlocked on this device" : "Locked"}</p>
          <p className="mt-1 text-xs text-muted">{ready ? "Recipient key registered and linked." : "Setup incomplete."}</p>
          <Link className="mt-2 inline-flex min-h-11 items-center text-sm text-primary underline" href="/app/settings/keys">Keys and backup</Link>
        </Card>
        <Card title="Awaiting acknowledgement" titleAs="h2" padding="md" className="bg-[#f3f6f7]">
          <p className="text-3xl font-semibold tabular-nums">{mine.data ? awaiting.length : "…"}</p>
          <p className="text-xs text-muted">Of your recent disclosures</p>
        </Card>
        <Card title="Revision requested" titleAs="h2" padding="md" className="bg-[#f3f6f7]">
          <p className="text-3xl font-semibold tabular-nums">{mine.data ? revisions.length : "…"}</p>
          <p className="text-xs text-muted">Respond by preparing a new version</p>
        </Card>
      </div>
      {(offices.data?.items.length ?? 0) > 0 && (
        <Card title="Your research offices" titleAs="h2">
          <ul className="divide-y divide-line">
            {offices.data?.items.map((o) => (
              <li key={o.officeId} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex-1 font-medium">{o.publicName}</span>
                <span className="text-xs text-muted">{o.roles.join(", ")}</span>
                <Link className="inline-flex min-h-11 items-center gap-2 text-sm text-primary underline" href={`/app/office/${o.officeId}/inbox`}><Inbox aria-hidden className="size-4" />Inbox</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {(offices.data?.pendingSetup.length ?? 0) > 0 && (
        <Alert tone="info" title="Your office is not ready to receive disclosures.">Its trust root or roster is still waiting for chain confirmation. Refresh in a moment.</Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Recent disclosures" titleAs="h2">
          {mine.loading && ready && <LoadingBlock label="Loading" lines={2} />}
          {mine.error && <Alert tone="danger">{mine.error}</Alert>}
          {mine.data && mine.data.items.length === 0 && <EmptyState title="No disclosures yet." description="Start your first invention disclosure." />}
          <ul className="divide-y divide-line">
            {mine.data?.items.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                <Link className="font-mono text-sm font-medium text-primary underline" href={`/app/disclosures/${d.id}`}>{d.opaqueReference}</Link>
                <span className="text-xs text-muted tabular-nums">v{d.latestVersionNo ?? 0}</span>
                <span className="ml-auto"><StatusBadge status={workflowStatus(d.workflowState)} /></span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Recent activity" titleAs="h2">
          {notes.loading && <LoadingBlock label="Loading" lines={2} />}
          {notes.data && notes.data.items.length === 0 && <EmptyState icon={<Bell aria-hidden />} title="No activity yet." />}
          <ul className="divide-y divide-line">
            {notes.data?.items.map((n) => (
              <li key={n.id} className="py-3">
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={async () => {
                    await env.api.patch(`/notifications/${n.id}/read`);
                    window.location.href = `/app/disclosures/${n.disclosureId}`;
                  }}
                >
                  <span className={`block text-sm ${n.readAt ? "" : "font-semibold"}`}>{EVENT_LABEL[n.type] ?? n.type}</span>
                  <span className="block text-xs text-muted tabular-nums">{n.opaqueReference} · {fmtTime(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
