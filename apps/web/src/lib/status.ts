import type { Status } from "@/components/ui/StatusBadge";

export function workflowStatus(state: string): Status {
  switch (state) {
    case "awaiting_review":
      return "awaiting";
    case "in_review":
      return "in_review";
    case "revision_requested":
      return "revision_requested";
    case "acknowledged":
      return "acknowledged";
    case "closed":
      return "closed";
    case "withdrawn":
      return "withdrawn";
    default:
      return "draft";
  }
}

export const EVENT_LABEL: Record<string, string> = {
  version_submitted: "Version submitted",
  revision_submitted: "Revision submitted",
  reviewer_assigned: "Reviewer assigned",
  version_acknowledged: "Version acknowledged",
  historic_acknowledgement: "Acknowledgement recorded for an earlier version",
  revision_requested: "Revision requested",
  comment_added: "Encrypted comment added",
  access_granted: "Access granted to a version",
  access_revoked: "Future access removed",
  disclosure_closed: "Disclosure closed",
  disclosure_reopened: "Disclosure reopened",
  disclosure_withdrawn: "Disclosure withdrawn",
};

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Not yet";

export const short = (s: string | null | undefined, n = 10) => (s ? `${s.slice(0, n)}…${s.slice(-6)}` : "");
