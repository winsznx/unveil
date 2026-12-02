import Link from "next/link";
import type { ReactElement } from "react";

import { Logo } from "@/components/brand/Logo";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { PUBLIC_NAV } from "@/lib/site";

import { PublicMobileMenu } from "./PublicMobileMenu";
import { SkipLink } from "./SkipLink";
import { TestnetBanner } from "./TestnetBanner";

export function PublicHeader(): ReactElement {
  return (
    <header className="relative border-b border-line bg-surface">
      <SkipLink />
      <TestnetBanner />
      <div className="mx-auto flex h-16 max-w-landing items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="-ml-1 flex min-h-11 items-center rounded-lg px-1">
          <Logo />
          <span className="sr-only">, home</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {PUBLIC_NAV.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-[0.9375rem] font-medium text-muted hover:bg-sunken hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
          <ButtonLink href="/connect" size="sm" className="ml-2">
            Start a disclosure
          </ButtonLink>
        </nav>
        <PublicMobileMenu links={PUBLIC_NAV} />
      </div>
    </header>
  );
}
