import type { ReactElement } from "react";

import { cn } from "@/lib/cn";

export interface SkeletonProps {
  /** Size it with utilities, e.g. "h-4 w-40". */
  className?: string;
}

/** Decorative placeholder. Announce loading separately, e.g. with LiveRegion or LoadingBlock. */
export function Skeleton({ className }: SkeletonProps): ReactElement {
  return (
    <span
      aria-hidden
      className={cn("block animate-pulse rounded-md bg-sunken motion-reduce:animate-none", className)}
    />
  );
}

export interface LoadingBlockProps {
  /** Announced to assistive technology, e.g. "Loading your disclosures". */
  label: string;
  lines?: number;
  className?: string;
}

export function LoadingBlock({ label, lines = 3, className }: LoadingBlockProps): ReactElement {
  return (
    <div role="status" className={cn("flex flex-col gap-3", className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cn("h-4", index === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}
