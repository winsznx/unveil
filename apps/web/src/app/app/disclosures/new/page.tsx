"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { OfficeSummary } from "@unveil/client";
import { UnlockGate } from "@/components/app/UnlockGate";
import { DisclosureEditor } from "@/components/disclosure/DisclosureEditor";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

function NewDisclosure() {
  const { env, session } = useApp();
  const params = useSearchParams();
  const [officeId, setOfficeId] = useState<string | null>(params.get("office"));
  const offices = useLoad<{ items: OfficeSummary[] }>(() => env.api.get("/offices"), [env]);
  if (session?.link?.status !== "active") {
    return (
      <Alert tone="warning" title="Your encryption account is not ready.">
        <Link className="underline" href="/setup/account">Finish account setup</Link> before preparing a disclosure.
      </Alert>
    );
  }
  if (officeId) {
    return (
      <UnlockGate reason="Unlock your key to encrypt this disclosure on this device.">
        <DisclosureEditor officeId={officeId} disclosureId={null} expectedLatestDigest={null} versionLabel={1} />
      </UnlockGate>
    );
  }
  if (offices.loading) return <LoadingBlock label="Loading research offices" />;
  if (offices.error) return <Alert tone="danger" title="Could not load research offices." actions={<Button size="sm" variant="secondary" onClick={() => void offices.reload()}>Retry</Button>}>{offices.error}</Alert>;
  const list = offices.data?.items ?? [];
  if (list.length === 0) return <EmptyState title="No research office found." description="An office has to publish its signed roster before it can receive disclosures." />;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {list.map((o) => (
        <Card key={o.id} title={o.publicName} titleAs="h2" description={o.ready ? "Accepting disclosures. Recipient keys published." : "This office is not ready to receive disclosures."}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={o.trustKind === "demo" ? "warning" : "info"}>{o.trustKind === "demo" ? "Test office, self-attested" : "Self-attested"}</Badge>
            <Badge>Roster {o.rosterSequence}</Badge>
          </div>
          <div className="mt-4 flex gap-2">
            <Button disabled={!o.ready || !o.acceptingDisclosures} onClick={() => setOfficeId(o.id)}>Choose this office</Button>
            <Link className="inline-flex min-h-11 items-center px-2 text-sm text-primary underline" href={`/app/offices/${o.id}`}>View office</Link>
          </div>
        </Card>
      ))}
    </div>
  );
}

export default function NewDisclosurePage() {
  return (
    <div className="mx-auto max-w-form space-y-6">
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">New invention disclosure</h1>
        <p className="text-muted">Choose your research office, complete the form and seal it on this device.</p>
      </div>
      <Suspense>
        <NewDisclosure />
      </Suspense>
    </div>
  );
}
