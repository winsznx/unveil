"use client";

import Link from "next/link";
import { useState } from "react";
import type { OfficeSummary } from "@unveil/client";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

export default function OfficesPage() {
  const { env } = useApp();
  const [q, setQ] = useState("");
  const list = useLoad<{ items: OfficeSummary[] }>(() => env.api.get("/offices"), [env]);
  const rows = (list.data?.items ?? []).filter((o) => o.publicName.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Research offices</h1>
        <p className="text-muted">Each office publishes a signed roster of recipients, anchored on Diana. Offices here are self-attested test offices, not verified institutions.</p>
      </div>
      <div className="max-w-sm">
        <label htmlFor="office-search" className="text-sm font-medium">Search offices</label>
        <Input id="office-search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.loading && <LoadingBlock label="Loading directory" />}
      {list.error && <Alert tone="danger">{list.error}</Alert>}
      {list.data && rows.length === 0 && <EmptyState title="No research office found." />}
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((o) => (
          <Card key={o.id} title={o.publicName} titleAs="h2">
            <div className="flex flex-wrap gap-2">
              <Badge tone="warning">Test office, self-attested</Badge>
              <Badge tone={o.ready ? "success" : "danger"}>{o.ready ? "Recipient keys published" : "Not ready"}</Badge>
            </div>
            <p className="mt-3 break-all font-mono text-xs text-muted">Roster {o.rosterSequence} · {o.rosterDigest?.slice(0, 24)}</p>
            <div className="mt-3 flex gap-3">
              <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline" href={`/app/offices/${o.id}`}>View office</Link>
              {o.ready && <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline" href={`/app/disclosures/new?office=${o.id}`}>Submit to this office</Link>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
