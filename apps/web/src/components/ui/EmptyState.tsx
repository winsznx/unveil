import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  /** Decorative icon element, e.g. `<Inbox aria-hidden />`. */
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  /** Primary next step, e.g. a ButtonLink "Start a disclosure". */
  action?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  headingLevel = 2,
  className,
}: EmptyStateProps): ReactElement {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 rounded-xl border border-dashed border-line-strong/60 bg-surface px-5 py-8 sm:px-8",
        className,
      )}
    >
      {icon && (
        <span className="inline-flex size-10 items-center justify-center rounded-lg bg-sunken text-muted [&>svg]:size-5">
          {icon}
        </span>
      )}
      <div className="max-w-prose">
        <Heading className="text-base font-semibold text-ink">{title}</Heading>
        {description && <div className="mt-1 text-[0.9375rem] text-muted">{description}</div>}
      </div>
      {action && <div className="mt-1 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}
