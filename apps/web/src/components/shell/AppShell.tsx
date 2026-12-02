"use client";

import type { LucideIcon } from "lucide-react";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/cn";
import { MAIN_CONTENT_ID, SkipLink } from "./SkipLink";
import { TestnetBanner } from "./TestnetBanner";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

export interface NavSection {
  label?: string;
  items: NavItem[];
}

export interface AppShellProps {
  nav: NavSection[];
  title: string;
  actions?: ReactNode;
  account?: ReactNode;
  children: ReactNode;
}

function NavList({ nav, pathname, onNavigate }: { nav: NavSection[]; pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Workspace" className="flex flex-col gap-5 px-3 py-4">
      {nav.map((section, i) => (
        <div key={section.label ?? i}>
          {section.label && <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted">{section.label}</p>}
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = pathname === item.href || (item.href !== "/app" && pathname.startsWith(`${item.href}/`));
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-medium",
                      active ? "bg-primary-soft text-primary" : "text-muted hover:bg-sunken hover:text-ink",
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.badge ? (
                      <span className="rounded-full bg-primary px-2 text-xs font-semibold tabular-nums text-white">
                        {item.badge}
                        <span className="sr-only"> unread</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ nav, title, actions, account, children }: AppShellProps): ReactElement {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="min-h-screen bg-canvas">
      <SkipLink />
      <TestnetBanner />
      <div className="flex">
        <aside className="sticky top-0 hidden h-screen w-sidebar shrink-0 flex-col border-r border-line bg-surface md:flex">
          <div className="flex h-topbar items-center border-b border-line px-5">
            <Link href="/app" className="flex min-h-11 items-center">
              <Logo />
              <span className="sr-only">, workspace overview</span>
            </Link>
          </div>
          <div className="flex-1 overflow-y-auto">
            <NavList nav={nav} pathname={pathname} />
          </div>
          {account && <div className="border-t border-line p-3">{account}</div>}
        </aside>

        {open && (
          <div className="fixed inset-0 z-40 md:hidden">
            <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
            <div id="mobile-nav" role="dialog" aria-modal="true" aria-label="Navigation" className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-xl">
              <div className="flex h-topbar items-center justify-between border-b border-line px-4">
                <Logo />
                <button type="button" onClick={() => { setOpen(false); toggleRef.current?.focus(); }} className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-sunken" aria-label="Close navigation">
                  <X aria-hidden className="size-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <NavList nav={nav} pathname={pathname} onNavigate={() => setOpen(false)} />
              </div>
              {account && <div className="border-t border-line p-3">{account}</div>}
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-topbar items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
            <button
              ref={toggleRef}
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-sunken md:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen(true)}
            >
              <Menu aria-hidden className="size-5" />
              <span className="sr-only">Open navigation</span>
            </button>
            <p className="flex-1 truncate text-base font-semibold text-ink">{title}</p>
            {actions}
          </header>
          <main id={MAIN_CONTENT_ID} tabIndex={-1} className="mx-auto w-full max-w-landing flex-1 px-4 py-6 sm:px-6 sm:py-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
