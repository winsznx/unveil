import { CircleAlert } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/cn";

/** Spread onto the control rendered inside a Field. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-required"?: true;
  invalid: boolean;
}

export interface FieldProps {
  /** Control id. FormErrorSummary links to `#${id}`. */
  id: string;
  label: ReactNode;
  help?: ReactNode;
  error?: string;
  required?: boolean;
  /** Shows "Optional" beside the label. Prefer marking optional fields over required ones. */
  optional?: boolean;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

export function Field({
  id,
  label,
  help,
  error,
  required = false,
  optional = false,
  className,
  children,
}: FieldProps): ReactElement {
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, helpId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
        {optional && <span className="ml-2 font-normal text-muted">Optional</span>}
      </label>
      {help && (
        <p id={helpId} className="text-sm text-muted">
          {help}
        </p>
      )}
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-required": required ? true : undefined,
        invalid: Boolean(error),
      })}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="sr-only">Error: </span>
            {error}
          </span>
        </p>
      )}
    </div>
  );
}
