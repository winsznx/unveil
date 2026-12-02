import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/cn";

export type AlertTone = "info" | "success" | "warning" | "danger";

const TONES: Record<AlertTone, { box: string; icon: LucideIcon; accent: string; prefix: string }> = {
  info: { box: "border-info/30 bg-info-soft", icon: Info, accent: "text-info", prefix: "Information" },
  success: { box: "border-success/30 bg-success-soft", icon: CircleCheck, accent: "text-success", prefix: "Success" },
  warning: { box: "border-warning/30 bg-warning-soft", icon: TriangleAlert, accent: "text-warning", prefix: "Warning" },
  danger: { box: "border-danger/30 bg-danger-soft", icon: CircleAlert, accent: "text-danger", prefix: "Error" },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  /**
   * Live-region role. Defaults to "alert" for danger and "status" otherwise.
   * Use "none" for static notices present on first render so they are not re-announced.
   */
  role?: "status" | "alert" | "none";
  actions?: ReactNode;
  className?: string;
}

export function Alert({ tone = "info", title, children, role, actions, className }: AlertProps): ReactElement {
  const config = TONES[tone];
  const Icon = config.icon;
  const resolvedRole = role ?? (tone === "danger" ? "alert" : "status");

  return (
    <div
      role={resolvedRole === "none" ? undefined : resolvedRole}
      className={cn("flex gap-3 rounded-lg border p-4 text-ink", config.box, className)}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", config.accent)} />
      <div className="min-w-0 flex-1">
        <span className="sr-only">{config.prefix}: </span>
        {title && <p className="font-semibold text-ink">{title}</p>}
        {children && <div className={cn("text-[0.9375rem]", title ? "mt-1" : undefined)}>{children}</div>}
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
