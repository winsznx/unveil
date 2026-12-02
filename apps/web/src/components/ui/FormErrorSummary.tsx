"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useId, useRef, type MouseEvent, type ReactElement } from "react";

export interface FormError {
  /** The id of the control to focus, matching Field `id`. */
  fieldId: string;
  message: string;
}

export interface FormErrorSummaryProps {
  errors: readonly FormError[];
  title?: string;
  /**
   * Focuses the summary when it mounts. Render it only when there are errors and
   * pass `key={submitAttempt}` to refocus it on each failed submit.
   */
  focusOnMount?: boolean;
}

export function FormErrorSummary({
  errors,
  title = "Fix the following before continuing",
  focusOnMount = true,
}: FormErrorSummaryProps): ReactElement | null {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);

  if (errors.length === 0) return null;

  function focusField(event: MouseEvent<HTMLAnchorElement>, fieldId: string): void {
    const target = document.getElementById(fieldId);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-labelledby={titleId}
      className="rounded-xl border-2 border-danger bg-surface p-4 sm:p-5"
    >
      <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold text-danger">
        <CircleAlert aria-hidden className="size-5 shrink-0" />
        {title}
      </h2>
      <ul className="mt-3 flex flex-col gap-1.5 pl-7">
        {errors.map((error) => (
          <li key={error.fieldId}>
            <a
              href={`#${error.fieldId}`}
              onClick={(event) => focusField(event, error.fieldId)}
              className="text-[0.9375rem] font-medium text-danger underline underline-offset-2 hover:no-underline"
            >
              {error.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
