"use client";

import Link from "next/link";
import { use, useState } from "react";
import type { DisclosureSummary } from "@unveil/client";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table } from "@/components/ui/Table";
import { Tabs } from "@/components/ui/Tabs";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { fmtTime, short, workflowStatus } from "@/lib/status";

const TABS = [
  { id: "received", label: "Received", states: ["awaiting_review"] },
  { id: "review", label: "In review", states: ["in_review"] },
  { id: "revision", label: "Revision requested", states: ["revision_requested"] },
  { id: "acknowledged", label: "Acknowledged", states: ["acknowledged"] },
  { id: "closed", label: "Closed", states: ["closed", "withdrawn"] },
];

export default function InboxPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = use(params);
  const { env } = useApp();
  const [tab, setTab] = useState("received");
  const inbox = useLoad<{ items: DisclosureSummary[]; myRoles: string[] }>(() => env.api.get(`/offices/${org}/inbox`), [env, org]);
  const items = inbox.data?.items ?? [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Office inbox</h1>
          <p className="text-muted">References and states only. Contents open on your device if you are a recipient of that version.</p>
        </div>
        <Button variant="secondary" onClick={() => void inbox.reload()}>Refresh</Button>
      </div>
      {inbox.loading && <LoadingBlock label="Loading inbox" />}
      {inbox.error && <Alert tone="danger" actions={<Button size="sm" variant="secondary" onClick={() => void inbox.reload()}>Retry</Button>}>{inbox.error}</Alert>}
      {inbox.data && (
        <Tabs
          label="Disclosure status"
          value={tab}
          onValueChange={setTab}
          tabs={TABS.map((t) => {
            const rows = items.filter((d) => t.states.includes(d.workflowState));
            return {
              id: t.id,
              label: t.label,
              count: rows.length,
              panel:
                rows.length === 0 ? (
                  <EmptyState title="No disclosures awaiting review." headingLevel={3} />
                ) : (
                  <Table
                    caption={t.label}
                    captionHidden
                    rows={rows}
                    getRowKey={(r) => r.id}
                    columns={[
                      { key: "ref", header: "Reference", primary: true, cell: (r) => <Link className="font-mono font-medium text-primary underline" href={`/app/office/${org}/disclosures/${r.id}`}>{r.opaqueReference}</Link> },
                      { key: "v", header: "Version", cell: (r) => <span className="tabular-nums">{r.latestVersionNo}</span> },
                      { key: "s", header: "Status", cell: (r) => <StatusBadge status={workflowStatus(r.workflowState)} /> },
                      { key: "t", header: "Submitted", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{fmtTime(r.submittedAt)}</span> },
                      { key: "a", header: "Assigned", hideOnMobile: true, cell: (r) => (r.assignees?.length ? r.assignees.map((a) => short(a)).join(", ") : "Unassigned") },
                    ]}
                  />
                ),
            };
          })}
        />
      )}
    </div>
  );
}
