import { CircleAlert } from "lucide-react";
import type { InputHTMLAttributes, ReactElement, ReactNode, Ref } from "react";

import { cn } from "@/lib/cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Required so FormErrorSummary can link to it. */
  id: string;
  label: ReactNode;
  description?: ReactNode;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Checkbox({
  id,
  label,
  description,
  error,
  className,
  ref,
  ...rest
}: CheckboxProps): ReactElement {
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, descriptionId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="flex items-start gap-3">
        <label
          htmlFor={id}
          className="-my-2.5 -ml-2.5 flex size-11 shrink-0 cursor-pointer items-center justify-center"
        >
          <input
            ref={ref}
            id={id}
            type="checkbox"
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              "size-5 cursor-pointer rounded border accent-primary",
              error ? "border-danger" : "border-line-strong",
            )}
            {...rest}
          />
        </label>
        <div className="min-w-0">
          <label htmlFor={id} className="cursor-pointer text-[0.9375rem] font-medium text-ink">
            {label}
          </label>
          {description && (
            <p id={descriptionId} className="mt-0.5 text-sm text-muted">
              {description}
            </p>
          )}
        </div>
      </div>
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 pl-8 text-sm font-medium text-danger">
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
