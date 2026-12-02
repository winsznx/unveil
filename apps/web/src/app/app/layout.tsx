"use client";

import { Building2, FilePlus2, Files, Inbox, KeyRound, LayoutDashboard, LogOut, Settings, ShieldCheck, UserRound, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AppShell, type NavSection } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/Button";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

interface MyOffices {
  items: { officeId: string; publicName: string; slug: string; roles: string[] }[];
  pendingSetup: { officeId: string; publicName: string }[];
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const { session, env, signOut, account, lock } = useApp();
  const router = useRouter();
  const active = session?.link?.status === "active";
  const offices = useLoad<MyOffices>(active ? () => env.api.get("/me/offices") : null, [active, env]);
  const notes = useLoad<{ unread: number }>(session ? () => env.api.get("/notifications?unread=true") : null, [session, env]);

  useEffect(() => {
    if (session === null) router.replace("/connect");
  }, [session, router]);

  if (!session) {
    return (
      <div className="mx-auto max-w-form p-8">
        <LoadingBlock label="Checking your session" />
      </div>
    );
  }

  const nav: NavSection[] = [
    {
      items: [
        { href: "/app", label: "Overview", icon: LayoutDashboard, badge: notes.data?.unread || undefined },
        { href: "/app/disclosures", label: "My disclosures", icon: Files },
        { href: "/app/disclosures/new", label: "New disclosure", icon: FilePlus2 },
        { href: "/app/offices", label: "Research offices", icon: Building2 },
      ],
    },
    ...(offices.data?.items ?? []).map((o) => ({
      label: o.publicName,
      items: [
        { href: `/app/office/${o.officeId}/inbox`, label: "Inbox", icon: Inbox },
        ...(o.roles.includes("admin")
          ? [
              { href: `/app/office/${o.officeId}/members`, label: "Members", icon: Users },
              { href: `/app/office/${o.officeId}/settings`, label: "Office settings", icon: Settings },
            ]
          : []),
      ],
    })),
    {
      label: "Account",
      items: [
        { href: "/app/settings/keys", label: "Keys and backup", icon: KeyRound },
        { href: "/app/settings/profile", label: "Profile", icon: UserRound },
        ...(active && (offices.data?.items.length ?? 0) === 0 ? [{ href: "/app/office/setup", label: "Set up an office", icon: ShieldCheck }] : []),
      ],
    },
  ];

  return (
    <AppShell
      nav={nav}
      title="Unveil workspace"
      actions={
        account ? (
          <Button variant="secondary" size="sm" onClick={lock}>
            Lock keys
          </Button>
        ) : undefined
      }
      account={
        <div className="space-y-2 text-xs">
          <p className="text-muted">QoreX account</p>
          <p className="truncate font-mono text-ink" title={session.qorexAddress}>{session.qorexAddress}</p>
          {session.link && (
            <>
              <p className="text-muted">Encryption account</p>
              <p className="truncate font-mono text-ink" title={session.link.dedicatedAddress}>{session.link.dedicatedAddress}</p>
            </>
          )}
          <Button variant="ghost" size="sm" fullWidth icon={<LogOut aria-hidden />} onClick={async () => { await signOut(); router.replace("/"); }}>
            Sign out
          </Button>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
