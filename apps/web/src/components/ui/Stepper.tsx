import { Check } from "lucide-react";
import type { ReactElement } from "react";

import { cn } from "@/lib/cn";

export interface StepperStep {
  id: string;
  label: string;
}

export interface StepperProps {
  steps: readonly StepperStep[];
  /** Zero-based index of the current step. Earlier steps render as complete. */
  current: number;
  label?: string;
  /** When provided, completed steps become buttons that navigate back. Client components only. */
  onStepSelect?: (index: number) => void;
  className?: string;
}

export function Stepper({
  steps,
  current,
  label = "Progress",
  onStepSelect,
  className,
}: StepperProps): ReactElement {
  const currentStep = steps[current];

  return (
    <nav aria-label={label} className={cn("w-full", className)}>
      <p className="mb-3 text-sm text-muted sm:hidden">
        <span className="font-tabular">
          Step {current + 1} of {steps.length}
        </span>
        {currentStep && <span className="font-medium text-ink">: {currentStep.label}</span>}
      </p>
      <ol className="flex items-start gap-1 sm:gap-2">
        {steps.map((step, index) => {
          const state = index < current ? "complete" : index === current ? "current" : "upcoming";
          const marker = (
            <span
              aria-hidden
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold font-tabular",
                state === "complete" && "border-primary bg-primary text-white",
                state === "current" && "border-primary bg-surface text-primary ring-2 ring-primary/20",
                state === "upcoming" && "border-line-strong bg-surface text-muted",
              )}
            >
              {state === "complete" ? <Check className="size-4" /> : index + 1}
            </span>
          );
          const text = (
            <span
              aria-hidden
              className={cn(
                "hidden text-left text-sm leading-tight sm:block",
                state === "current" ? "font-semibold text-ink" : "text-muted",
              )}
            >
              {step.label}
            </span>
          );
          const srState = state === "complete" ? " (completed)" : state === "current" ? " (current step)" : "";

          return (
            <li
              key={step.id}
              aria-current={state === "current" ? "step" : undefined}
              className="flex min-w-0 flex-1 flex-col gap-2"
            >
              <span
                aria-hidden
                className={cn("h-1 w-full rounded-full", index <= current ? "bg-primary" : "bg-line")}
              />
              {state === "complete" && onStepSelect ? (
                <button
                  type="button"
                  onClick={() => onStepSelect(index)}
                  className="-m-1 flex min-h-11 items-center gap-2 rounded-md p-1 hover:bg-sunken sm:items-start"
                >
                  {marker}
                  {text}
                  <span className="sr-only">
                    {step.label}
                    {srState}
                  </span>
                </button>
              ) : (
                <span className="flex items-center gap-2 sm:items-start">
                  {marker}
                  {text}
                  <span className="sr-only">
                    {step.label}
                    {srState}
                  </span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
