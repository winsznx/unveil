import Link from "next/link";
import type { ReactElement } from "react";
import { Logo } from "@/components/brand/Logo";
import { FOOTER_LINKS } from "@/lib/site";

export function PublicFooter(): ReactElement {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex max-w-landing flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm space-y-2">
          <Logo />
          <p className="text-sm text-muted">
            Confidential invention disclosure for researchers and technology-transfer offices. A Diana testnet demonstration, not a patent filing service.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3">
            {FOOTER_LINKS.map((l) => (
              <li key={l.href}>
                {l.external ? (
                  <a href={l.href} rel="noopener noreferrer" target="_blank" className="inline-flex min-h-11 items-center text-sm text-muted hover:text-ink">
                    {l.label}
                  </a>
                ) : (
                  <Link href={l.href} className="inline-flex min-h-11 items-center text-sm text-muted hover:text-ink">
                    {l.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
