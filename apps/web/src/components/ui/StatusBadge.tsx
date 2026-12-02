import {
  Archive,
  BadgeCheck,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  CircleX,
  Clock,
  Eye,
  FilePenLine,
  History,
  Hourglass,
  PencilLine,
  Send,
  ShieldCheck,
  ShieldX,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { ReactElement } from "react";

import { Badge, type Tone } from "./Badge";

export type Status =
  | "draft"
  | "submitted"
  | "awaiting"
  | "in_review"
  | "revision_requested"
  | "acknowledged"
  | "historic"
  | "closed"
  | "withdrawn"
  | "pending"
  | "confirmed"
  | "failed"
  | "invalid"
  | "indeterminate"
  | "valid"
  | "not_checked";

interface StatusPresentation {
  label: string;
  tone: Tone;
  icon: LucideIcon;
}

export const STATUS_PRESENTATION: Readonly<Record<Status, StatusPresentation>> = {
  draft: { label: "Draft", tone: "neutral", icon: PencilLine },
  submitted: { label: "Submitted", tone: "info", icon: Send },
  awaiting: { label: "Awaiting acknowledgement", tone: "info", icon: Hourglass },
  in_review: { label: "In review", tone: "info", icon: Eye },
  revision_requested: { label: "Revision requested", tone: "warning", icon: FilePenLine },
  acknowledged: { label: "Acknowledged", tone: "success", icon: BadgeCheck },
  historic: { label: "Earlier version", tone: "neutral", icon: History },
  closed: { label: "Closed", tone: "neutral", icon: Archive },
  withdrawn: { label: "Withdrawn", tone: "neutral", icon: Undo2 },
  pending: { label: "Pending confirmation", tone: "warning", icon: Clock },
  confirmed: { label: "Confirmed", tone: "success", icon: CircleCheck },
  failed: { label: "Failed", tone: "danger", icon: CircleX },
  invalid: { label: "Invalid", tone: "danger", icon: ShieldX },
  indeterminate: { label: "Inconclusive", tone: "warning", icon: CircleQuestionMark },
  valid: { label: "Valid", tone: "success", icon: ShieldCheck },
  not_checked: { label: "Not checked", tone: "neutral", icon: CircleDashed },
};

export interface StatusBadgeProps {
  status: Status;
  /** Overrides the default label, e.g. "Version 2 acknowledged". Keep it meaningful without color. */
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps): ReactElement {
  const presentation = STATUS_PRESENTATION[status];
  const Icon = presentation.icon;
  return (
    <Badge tone={presentation.tone} icon={<Icon aria-hidden />} className={className}>
      {label ?? presentation.label}
    </Badge>
  );
}
