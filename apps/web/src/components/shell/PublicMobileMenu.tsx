"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react";

import { ButtonLink } from "@/components/ui/ButtonLink";
import type { NavLink } from "@/lib/site";

export interface PublicMobileMenuProps {
  links: readonly NavLink[];
}

export function PublicMobileMenu({ links }: PublicMobileMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  function close(returnFocus: boolean): void {
    setOpen(false);
    if (returnFocus) toggleRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      close(true);
    }
  }

  return (
    <div className="md:hidden" onKeyDown={handleKeyDown}>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="-mr-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-[0.9375rem] font-medium text-ink hover:bg-sunken"
      >
        {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
        Menu
      </button>
      <nav
        id={panelId}
        aria-label="Main"
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 border-b border-line bg-surface px-4 pt-2 pb-4 shadow-md"
      >
        <ul className="flex flex-col">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                onClick={() => close(false)}
                className="flex min-h-12 items-center rounded-lg px-2 text-base font-medium text-ink hover:bg-sunken"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <ButtonLink href="/connect" fullWidth className="mt-3">
          Start a disclosure
        </ButtonLink>
      </nav>
    </div>
  );
}
