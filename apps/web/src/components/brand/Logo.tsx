import type { ReactElement } from "react";

import { cn } from "@/lib/cn";

export interface LogoMarkProps {
  className?: string;
}

/**
 * A document with its corner folded open over a round seal: the sealed version
 * and the moment it is opened by the recipient.
 */
export function LogoMark({ className }: LogoMarkProps): ReactElement {
  return (
    <svg viewBox="0 0 32 32" aria-hidden focusable="false" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="8" fill="#145B53" />
      <path d="M9 7.5h9.5l5.5 5.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 8 24V9a1.5 1.5 0 0 1 1-1.5Z" fill="#FFFFFF" />
      <path d="M18.5 7.5V12a1 1 0 0 0 1 1H24" fill="none" stroke="#145B53" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M11.5 12.5h4.5M11.5 16h9" stroke="#526575" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="16" cy="21.25" r="3.25" fill="#145B53" />
      <path d="m14.6 21.3 1 1 1.9-2" fill="none" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export interface LogoProps {
  className?: string;
  markClassName?: string;
}

export function Logo({ className, markClassName }: LogoProps): ReactElement {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClassName} />
      <span className="text-lg font-semibold tracking-[-0.01em] text-ink">Unveil</span>
    </span>
  );
}
