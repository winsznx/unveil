import type { ProofStatus } from "@unveil/shared";

export type ProofField =
  | "schemaValid"
  | "submissionSignature"
  | "submissionChain"
  | "reviewerSignature"
  | "reviewerChain"
  | "accountBinding"
  | "authorityAtEvent"
  | "contentMatch";

export type Overall = "valid" | "invalid" | "indeterminate";
export type InstitutionIdentity = "self_attested" | "demo";

export interface VerificationMessage {
  level: "ok" | "warn" | "error";
  text: string;
}

export interface VerificationResult extends Record<ProofField, ProofStatus> {
  institutionIdentity: InstitutionIdentity;
  /** A single receipt cannot prove that its version is the latest one, so this is always `not_checked`. */
  latestStatus: ProofStatus;
  overall: Overall;
  checkedAt: string;
  sources: string[];
  messages: VerificationMessage[];
}

const RANK: Record<ProofStatus, number> = {
  not_checked: 0,
  not_applicable: 0,
  valid: 1,
  indeterminate: 2,
  invalid: 3,
};

/** Collects proof statuses that only ever get worse, plus the messages explaining why. */
export class Findings {
  readonly status: Record<ProofField, ProofStatus>;
  readonly messages: VerificationMessage[] = [];

  constructor(initial: Record<ProofField, ProofStatus>) {
    this.status = { ...initial };
  }

  pass(field: ProofField, text: string): void {
    this.raise(field, "valid");
    this.note("ok", text);
  }

  unresolved(field: ProofField, text: string): void {
    this.raise(field, "indeterminate");
    this.note("warn", text);
  }

  invalid(field: ProofField, text: string): void {
    this.raise(field, "invalid");
    this.note("error", text);
  }

  note(level: VerificationMessage["level"], text: string): void {
    if (!this.messages.some((m) => m.level === level && m.text === text)) this.messages.push({ level, text });
  }

  private raise(field: ProofField, to: ProofStatus): void {
    if (RANK[to] > RANK[this.status[field]]) this.status[field] = to;
  }
}

/**
 * Any invalid proof makes the receipt invalid. Otherwise every essential
 * proof must be valid; content match is optional and never essential.
 */
export function overallOf(status: Record<ProofField, ProofStatus>, hasAcknowledgement: boolean): Overall {
  if (Object.values(status).includes("invalid")) return "invalid";
  const essential: ProofField[] = ["schemaValid", "submissionSignature", "submissionChain", "accountBinding", "authorityAtEvent"];
  if (hasAcknowledgement) essential.push("reviewerSignature", "reviewerChain");
  return essential.every((field) => status[field] === "valid") ? "valid" : "indeterminate";
}
