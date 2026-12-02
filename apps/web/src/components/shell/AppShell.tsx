"use client";

import type { LucideIcon } from "lucide-react";
import { FilePlus2, MoreHorizontal, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactElement, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { MAIN_CONTENT_ID, SkipLink } from "./SkipLink";
import { TestnetBanner } from "./TestnetBanner";
import "./workspace.css";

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
  crumbs: string[];
  identity: { title: string; subtitle: string; initial: string };
  help?: ReactNode;
  footerLinks?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

const isActive = (pathname: string, href: string) => pathname === href || (href !== "/app" && pathname.startsWith(`${href}/`));

export function AppShell({ nav, crumbs, identity, help, footerLinks, actions, children }: AppShellProps): ReactElement {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const flat = nav.flatMap((s) => s.items);
  const primary = flat.slice(0, 3);

  return (
    <>
      <SkipLink />
      <TestnetBanner />
      <div className="product-shell">
        <aside className="workspace-rail" aria-label="Workspace">
          <div>
            <Link href="/" className="workspace-logo" aria-label="Unveil website">
              <Logo />
            </Link>
            <div className="workspace-org">
              <span className="workspace-avatar" aria-hidden="true">{identity.initial}</span>
              <div className="min-w-0">
                <strong title={identity.title}>{identity.title}</strong>
                <span>{identity.subtitle}</span>
              </div>
            </div>
            {nav.map((section, i) => (
              <div key={section.label ?? i}>
                {section.label && <p className="workspace-section-label">{section.label}</p>}
                <nav className="workspace-navigation" aria-label={section.label ?? "Main navigation"}>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.href) ? "page" : undefined}>
                        <Icon aria-hidden className="size-[18px] shrink-0" />
                        <span className="truncate">{item.label}</span>
                        {item.badge ? (
                          <span className="workspace-badge">
                            {item.badge}
                            <span className="sr-only"> unread</span>
                          </span>
                        ) : null}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            ))}
            <div className="workspace-create">
              <ButtonLink href="/app/disclosures/new" fullWidth icon={<FilePlus2 aria-hidden />}>
                New disclosure
              </ButtonLink>
            </div>
          </div>
          <div>
            {help && <div className="workspace-help">{help}</div>}
            {footerLinks}
            <div className="workspace-footer">Every version, its own receipt.</div>
          </div>
        </aside>

        <div className="product-workspace">
          <header className="workspace-topbar">
            <nav aria-label="Breadcrumb" className="workspace-breadcrumbs">
              {crumbs.map((c, i) => (
                <span key={`${c}-${i}`} className="flex items-center gap-2.5">
                  {i > 0 && <span aria-hidden="true" className="breadcrumb-divider">/</span>}
                  <span aria-current={i === crumbs.length - 1 ? "page" : undefined} className="truncate">{c}</span>
                </span>
              ))}
            </nav>
            <div className="workspace-topbar-actions">
              {actions}
              <Link href="/" className="website-link hidden sm:inline-flex">Back to website ↗</Link>
            </div>
          </header>
          <main id={MAIN_CONTENT_ID} tabIndex={-1} className="page-content">
            {children}
          </main>
        </div>

        <nav className="workspace-mobile-nav" aria-label="Mobile navigation">
          {primary.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} onClick={() => setMore(false)} aria-current={isActive(pathname, item.href) ? "page" : undefined}>
                <Icon aria-hidden className="size-5" />
                {item.label}
              </Link>
            );
          })}
          <button type="button" onClick={() => setMore(!more)} aria-expanded={more} aria-controls="mobile-more">
            <MoreHorizontal aria-hidden className="size-5" />
            More
          </button>
        </nav>
        {more && (
          <div id="mobile-more" className="workspace-mobile-more">
            <div className="flex items-center justify-between px-3 py-2">
              <strong className="text-sm">{identity.title}</strong>
              <button type="button" onClick={() => setMore(false)} aria-label="Close menu" className="!w-auto">
                <X aria-hidden className="size-5" />
              </button>
            </div>
            {flat.slice(3).map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setMore(false)}>
                {item.label}
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
            <Link href="/" onClick={() => setMore(false)}>Back to website<span aria-hidden="true">↗</span></Link>
          </div>
        )}
      </div>
    </>
  );
}
