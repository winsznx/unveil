import { disclosureFormSchema, randomUuid, type DisclosureForm } from "@unveil/shared";

export interface EditorFile {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export function emptyForm(): DisclosureForm {
  return {
    title: "",
    summary: "",
    details: "",
    stage: "idea",
    applications: "",
    priorArt: "",
    references: [],
    contributors: [{ id: randomUuid(), name: "", affiliation: "", contribution: "", email: "", accountAddress: "" }],
    fundingStatus: "unknown",
    funding: [],
    publicDisclosureStatus: "unknown",
    publicDisclosures: [],
    relatedMaterial: "",
    otherFields: {},
    consent: { recipientsReviewed: false as true, policyRead: false as true, authorityToShare: false as true },
  };
}

export interface FieldError {
  fieldId: string;
  message: string;
  step: number;
}

const STEP_OF: Record<string, number> = {
  title: 1, summary: 1, details: 1, stage: 1, applications: 1, priorArt: 1, references: 1, relatedMaterial: 1,
  contributors: 2, fundingStatus: 2, funding: 2,
  publicDisclosureStatus: 3, publicDisclosures: 3,
  otherFields: 1,
  consent: 5,
};

const LABELS: Record<string, string> = {
  title: "Invention title must be 5 to 200 characters.",
  summary: "Short summary must be 20 to 2000 characters.",
  details: "Technical description must be 20 to 20000 characters.",
  contributors: "Each contributor needs a name. Email must be valid when given.",
  publicDisclosures: "Each public disclosure needs a date (YYYY-MM or YYYY-MM-DD) and a venue.",
  references: "References must be HTTPS links.",
  consent: "Confirm all three statements before sealing.",
  funding: "Each funding entry needs an organisation.",
};

export function validateForm(form: DisclosureForm, requiredQuestions: string[]): FieldError[] {
  const r = disclosureFormSchema.safeParse(form);
  const errors: FieldError[] = [];
  const seen = new Set<string>();
  if (!r.success) {
    for (const issue of r.error.issues) {
      const top = String(issue.path[0] ?? "form");
      if (seen.has(top)) continue;
      seen.add(top);
      errors.push({ fieldId: `f-${top}`, message: LABELS[top] ?? issue.message, step: STEP_OF[top] ?? 1 });
    }
  }
  for (const q of requiredQuestions) {
    const v = form.otherFields[q];
    if (v === undefined || v === "" || v === false) errors.push({ fieldId: `f-q-${q}`, message: "Answer the office's required question.", step: 1 });
  }
  if (form.fundingStatus === "present" && form.funding.length === 0) errors.push({ fieldId: "f-funding", message: "Add the funding source or choose a different funding status.", step: 2 });
  if (form.publicDisclosureStatus !== "none" && form.publicDisclosureStatus !== "unknown" && form.publicDisclosures.length === 0) {
    errors.push({ fieldId: "f-publicDisclosures", message: "Add the planned or past public disclosure.", step: 3 });
  }
  return errors;
}
