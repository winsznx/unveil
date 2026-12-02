import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/cn";

export interface CardProps {
  title?: ReactNode;
  titleAs?: "h2" | "h3" | "h4";
  description?: ReactNode;
  /** Right-aligned header controls, e.g. a Button or StatusBadge. */
  actions?: ReactNode;
  footer?: ReactNode;
  as?: "div" | "section" | "article";
  /** "none" lets children run edge to edge, e.g. a Table or list. */
  padding?: "none" | "md";
  className?: string;
  children?: ReactNode;
}

export function Card({
  title,
  titleAs: Heading = "h2",
  description,
  actions,
  footer,
  as: Element = "div",
  padding = "md",
  className,
  children,
}: CardProps): ReactElement {
  const hasHeader = title !== undefined || description !== undefined || actions !== undefined;

  return (
    <Element className={cn("rounded-[20px] border border-line bg-surface", className)}>
      {hasHeader && (
        <div className={cn("flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6", children === undefined && footer === undefined && "pb-5 sm:pb-6")}>
          <div className="min-w-0">
            {title !== undefined && <Heading className="text-[1.0625rem] font-semibold tracking-tight text-ink">{title}</Heading>}
            {description !== undefined && <div className="mt-1 text-sm text-muted">{description}</div>}
          </div>
          {actions !== undefined && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children !== undefined && (
        <div
          className={cn(
            padding === "md" ? "px-5 pb-5 sm:px-6 sm:pb-6" : hasHeader ? "pb-0" : "",
            padding === "md" && (hasHeader ? "pt-3 sm:pt-4" : "pt-4 sm:pt-5"),
            padding === "none" && hasHeader && "mt-3",
          )}
        >
          {children}
        </div>
      )}
      {footer !== undefined && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 sm:px-6">
          {footer}
        </div>
      )}
    </Element>
  );
}
