"use client";

import { Building2, FilePlus2, Files, Inbox, KeyRound, LayoutDashboard, LogOut, Settings, ShieldCheck, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
  const pathname = usePathname();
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

  const crumbs = ["Workspace", ...crumbsFor(pathname, offices.data?.items ?? [])];
  const short = (a: string) => `${a.slice(0, 10)}…${a.slice(-4)}`;

  return (
    <AppShell
      nav={nav}
      crumbs={crumbs}
      identity={{
        title: session.link ? short(session.link.dedicatedAddress) : short(session.qorexAddress),
        subtitle: session.link?.status === "active" ? "Encryption account linked" : "Encryption account not ready",
        initial: "U",
      }}
      actions={
        account ? (
          <Button variant="secondary" size="sm" onClick={lock}>
            Lock keys
          </Button>
        ) : undefined
      }
      help={
        <>
          <span className="workspace-help-icon" aria-hidden="true"><KeyRound className="size-4" /></span>
          <strong>{account ? "Keys unlocked in this tab." : "Keys stay on this device."}</strong>
          <p>{account ? "They lock after 10 minutes without activity." : "Unlock only when you open, seal or sign."}</p>
          <Link href="/app/settings/keys">Keys and backup <span aria-hidden="true">↗</span></Link>
        </>
      }
      footerLinks={
        <button type="button" className="workspace-settings w-full" onClick={async () => { await signOut(); router.replace("/"); }}>
          <LogOut aria-hidden className="size-[18px]" />
          Sign out
        </button>
      }
    >
      {children}
    </AppShell>
  );
}

function crumbsFor(path: string, offices: { officeId: string; publicName: string }[]): string[] {
  if (path === "/app") return ["Overview"];
  const office = offices.find((o) => path.includes(o.officeId));
  if (path.startsWith("/app/office/setup")) return ["Set up an office"];
  if (office) {
    if (path.endsWith("/inbox")) return [office.publicName, "Inbox"];
    if (path.endsWith("/members")) return [office.publicName, "Members"];
    if (path.endsWith("/settings")) return [office.publicName, "Settings"];
    return [office.publicName, "Disclosure"];
  }
  if (path === "/app/disclosures") return ["My disclosures"];
  if (path === "/app/disclosures/new") return ["My disclosures", "New disclosure"];
  if (path.endsWith("/revise")) return ["My disclosures", "Prepare revision"];
  if (path.startsWith("/app/disclosures/")) return ["My disclosures", "Disclosure"];
  if (path === "/app/offices") return ["Research offices"];
  if (path.startsWith("/app/offices/")) return ["Research offices", "Office"];
  if (path.startsWith("/app/settings/keys")) return ["Account", "Keys and backup"];
  if (path.startsWith("/app/settings/profile")) return ["Account", "Profile"];
  return [];
}
