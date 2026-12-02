"use client";

import { UserMinus, UserPlus } from "lucide-react";
import { use, useId, useState } from "react";
import { inviteMember, publishRoster } from "@unveil/client";
import type { Roster } from "@unveil/shared";
import { UnlockGate } from "@/components/app/UnlockGate";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { Select } from "@/components/ui/Select";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { TxLink } from "@/components/ui/TxLink";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { fmtTime } from "@/lib/status";

type Role = "admin" | "intake" | "reviewer" | "recovery";
interface MembersView {
  myRoles: string[];
  roster: Roster;
  rosterDigest: string;
  history: { id: string; sequence: number; rosterDigest: string; status: string; createdAt: string; txHash: string }[];
  revoked: { linkId: string; role: string; address: string }[];
}
interface Invites {
  items: { id: string; invitedQorexAddress: string; role: Role; state: string; expiresAt: string; accepted: { linkId: string; address: string; qorexAddress: string; cardDigest: string | null } | null }[];
}

export default function MembersPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = use(params);
  const { env, account, session } = useApp();
  const uid = useId();
  const act = useAction();
  const members = useLoad<MembersView>(() => env.api.get(`/offices/${org}/members`), [env, org]);
  const invites = useLoad<Invites>(() => env.api.get(`/offices/${org}/invitations`), [env, org]);
  const [addr, setAddr] = useState("");
  const [role, setRole] = useState<Role>("reviewer");
  const linkId = session?.link?.id as string;
  const reload = async () => Promise.all([members.reload(), invites.reload()]);

  if (members.loading) return <LoadingBlock label="Loading members" />;
  if (members.error || !members.data) return <Alert tone="danger">{members.error ?? "Could not load members."}</Alert>;
  const m = members.data;
  const admins = m.roster.members.filter((x) => x.roles.includes("admin"));
  const pending = invites.data?.items.filter((i) => i.state === "accepted_pending_roster") ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Members</h1>
        <p className="text-muted">Every membership change publishes a new signed roster, anchored on Diana. Removing a reviewer does not erase documents they already opened.</p>
      </div>
      <UnlockGate reason="Unlock to sign invitations and roster changes.">
        <Card title="Invite a member" titleAs="h2" description="Invite by QoreX address. The invitee accepts with their own encryption account, then you publish the updated roster.">
          <form
            className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              void act.run(async () => {
                await inviteMember(env, account!, linkId, org, addr.trim(), role);
                setAddr("");
                await invites.reload();
              });
            }}
          >
            <Field id={`${uid}-addr`} label="QoreX address">
              {(c) => <Input {...c} value={addr} placeholder="qor1..." onChange={(e) => setAddr(e.target.value)} required pattern="qor1[0-9a-z]{38}" />}
            </Field>
            <Field id={`${uid}-role`} label="Role">
              {(c) => <Select {...c} value={role} onChange={(e) => setRole(e.target.value as Role)} options={[{ value: "reviewer", label: "Reviewer" }, { value: "intake", label: "Intake officer" }, { value: "admin", label: "Administrator" }, { value: "recovery", label: "Recovery recipient" }]} />}
            </Field>
            <Button type="submit" icon={<UserPlus aria-hidden />} loading={act.busy}>Send invitation</Button>
          </form>
        </Card>
        {pending.length > 0 && (
          <Card title="Accepted, waiting for the roster" titleAs="h2">
            <ul className="divide-y divide-line">
              {pending.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="min-w-0 flex-1 break-all font-mono text-xs">{i.accepted?.address}</span>
                  <Badge>{i.role}</Badge>
                  <Button
                    size="sm"
                    loading={act.busy}
                    disabled={!i.accepted?.cardDigest}
                    onClick={() =>
                      void act.run(async (p) => {
                        const acc = i.accepted!;
                        const op = await publishRoster(env, account!, linkId, org, ({ roster }) => {
                          const existing = roster.members.find((x) => x.linkId === acc.linkId);
                          const others = roster.members.filter((x) => x.linkId !== acc.linkId);
                          const roles = Array.from(new Set([...(existing?.roles ?? []), i.role])) as Role[];
                          return { members: [...others, { linkId: acc.linkId, address: acc.address, qorexAddress: acc.qorexAddress, roles, cardDigest: acc.cardDigest as string, displayName: existing?.displayName ?? "" }] };
                        }, p);
                        if (op.state !== "finalized") throw new Error(`Roster ${op.state}: ${op.lastError ?? "waiting for confirmation"}`);
                        await reload();
                      })
                    }
                  >
                    Publish roster with this member
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <LiveRegion message={act.status} visible />
        {act.error && <Alert tone="danger">{act.error}</Alert>}
      </UnlockGate>
      <Card title={`Current roster, sequence ${m.roster.sequence}`} titleAs="h2">
        <ul className="divide-y divide-line">
          {m.roster.members.map((x) => (
            <li key={x.linkId} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{x.displayName || "Member"}</p>
                <p className="break-all font-mono text-xs text-muted">{x.address}</p>
              </div>
              <div className="flex flex-wrap gap-1">{x.roles.map((r) => <Badge key={r}>{r}</Badge>)}</div>
              {account && x.linkId !== linkId && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<UserMinus aria-hidden />}
                  disabled={x.roles.includes("admin") && admins.length <= 1}
                  onClick={() =>
                    void act.run(async (p) => {
                      if (!window.confirm("Remove future access for this member? This prevents new grants and future-version access. It does not erase copies already decrypted.")) return;
                      const op = await publishRoster(env, account, linkId, org, ({ roster }) => ({ members: roster.members.filter((y) => y.linkId !== x.linkId) }), p);
                      if (op.state !== "finalized") throw new Error(`Roster ${op.state}: ${op.lastError ?? ""}`);
                      await reload();
                    })
                  }
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Invitations" titleAs="h2">
        {invites.data?.items.length === 0 && <EmptyState title="No pending invitations." headingLevel={3} />}
        <ul className="divide-y divide-line">
          {invites.data?.items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-0 flex-1 break-all font-mono text-xs">{i.invitedQorexAddress}</span>
              <Badge>{i.role}</Badge>
              <Badge tone={i.state === "invited" ? "info" : i.state === "expired" ? "danger" : "success"}>{i.state.replace(/_/g, " ")}</Badge>
              <span className="text-xs text-muted tabular-nums">expires {fmtTime(i.expiresAt)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Roster history" titleAs="h2">
        <ul className="divide-y divide-line">
          {m.history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="tabular-nums font-medium">Sequence {h.sequence}</span>
              <Badge tone={h.status === "active" ? "success" : "neutral"}>{h.status}</Badge>
              <TxLink hash={h.txHash} />
              <span className="text-xs text-muted tabular-nums">{fmtTime(h.createdAt)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
