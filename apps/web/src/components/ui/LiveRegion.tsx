import type { ReactElement } from "react";

import { cn } from "@/lib/cn";

export interface LiveRegionProps {
  /** Current message. Keep the region mounted and change this value to announce. */
  message: string;
  politeness?: "polite" | "assertive";
  /** Visible regions double as on-screen status text. Defaults to screen-reader only. */
  visible?: boolean;
  className?: string;
}

export function LiveRegion({
  message,
  politeness = "polite",
  visible = false,
  className,
}: LiveRegionProps): ReactElement {
  return (
    <div
      role={politeness === "assertive" ? "alert" : "status"}
      aria-live={politeness}
      aria-atomic="true"
      className={cn(visible ? "text-sm text-muted" : "sr-only", className)}
    >
      {message}
    </div>
  );
}
