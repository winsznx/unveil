"use client";

import { acceptInvite } from "@unveil/client";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { fmtTime } from "@/lib/status";

type Role = "admin" | "intake" | "reviewer" | "recovery";

export function Invitations() {
  const { env, account, session } = useApp();
  const act = useAction();
  const list = useLoad<{ items: { id: string; officeId: string; officeName: string; role: Role; expiresAt: string }[] }>(() => env.api.get("/me/invitations"), [env]);
  if (!list.data || list.data.items.length === 0) return null;
  return (
    <Card title="Office invitations" titleAs="h2" description="Accepting signs a statement with your encryption account. The office then publishes a new roster that includes you.">
      <ul className="divide-y divide-line">
        {list.data.items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="flex-1 font-medium">{i.officeName}</span>
            <Badge>{i.role}</Badge>
            <span className="text-xs text-muted">expires {fmtTime(i.expiresAt)}</span>
            <Button
              size="sm"
              disabled={!account || session?.link?.status !== "active"}
              loading={act.busy}
              onClick={() => void act.run(async () => { await acceptInvite(env, account!, session!.link!.id, i); await list.reload(); })}
            >
              Accept invitation
            </Button>
          </li>
        ))}
      </ul>
      {!account && <p className="mt-2 text-xs text-muted">Unlock your key from any disclosure or the keys page to accept.</p>}
      {act.error && <Alert tone="danger">{act.error}</Alert>}
    </Card>
  );
}
