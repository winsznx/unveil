"use client";

import { FilePlus2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { DisclosureSummary } from "@unveil/client";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Select";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table } from "@/components/ui/Table";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { fmtTime, workflowStatus } from "@/lib/status";

export default function DisclosuresPage() {
  const { env } = useApp();
  const [filter, setFilter] = useState("all");
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useLoad<{ items: DisclosureSummary[]; nextCursor: string | null }>(() => env.api.get(`/disclosures?limit=25${cursor ? `&cursor=${cursor}` : ""}`), [env, cursor]);
  const rows = (list.data?.items ?? []).filter((d) => filter === "all" || d.workflowState === filter);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">My disclosures</h1>
          <p className="text-muted">Titles are encrypted. Open a disclosure and unlock your key to read its contents.</p>
        </div>
        <ButtonLink href="/app/disclosures/new" icon={<FilePlus2 aria-hidden />}>New disclosure</ButtonLink>
      </div>
      <div className="max-w-xs">
        <label htmlFor="filter" className="text-sm font-medium">Status</label>
        <Select
          id="filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          options={[
            { value: "all", label: "All" },
            { value: "draft", label: "Draft" },
            { value: "awaiting_review", label: "Awaiting acknowledgement" },
            { value: "in_review", label: "In review" },
            { value: "revision_requested", label: "Revision requested" },
            { value: "acknowledged", label: "Acknowledged" },
            { value: "closed", label: "Closed" },
            { value: "withdrawn", label: "Withdrawn" },
          ]}
        />
      </div>
      {list.loading && <LoadingBlock label="Loading your disclosures" />}
      {list.error && <Alert tone="danger" title="Could not load your disclosure list." actions={<Button size="sm" variant="secondary" onClick={() => void list.reload()}>Retry</Button>}>{list.error}</Alert>}
      {!list.loading && !list.error && rows.length === 0 && (
        <EmptyState title={filter === "all" ? "No disclosures yet." : "No disclosures match these filters."} description={filter === "all" ? "Start your first invention disclosure." : undefined} action={filter === "all" ? <ButtonLink href="/app/disclosures/new">Start a disclosure</ButtonLink> : undefined} />
      )}
      {rows.length > 0 && (
        <Table
          caption="Your disclosures"
          captionHidden
          rows={rows}
          getRowKey={(r) => r.id}
          columns={[
            { key: "ref", header: "Reference", primary: true, cell: (r) => <Link className="font-mono font-medium text-primary underline" href={`/app/disclosures/${r.id}`}>{r.opaqueReference}</Link> },
            { key: "office", header: "Office", cell: (r) => r.officeName },
            { key: "version", header: "Latest version", cell: (r) => <span className="tabular-nums">{r.latestVersionNo ?? "None"}</span> },
            { key: "status", header: "Status", cell: (r) => <StatusBadge status={workflowStatus(r.workflowState)} /> },
            { key: "updated", header: "Updated", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{fmtTime(r.updatedAt)}</span> },
          ]}
        />
      )}
      {list.data?.nextCursor && <Button variant="secondary" onClick={() => setCursor(list.data?.nextCursor ?? null)}>Next page</Button>}
    </div>
  );
}
