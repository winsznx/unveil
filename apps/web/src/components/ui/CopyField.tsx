"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useId, useState, type ReactElement } from "react";

import { cn } from "@/lib/cn";

type CopyState = "idle" | "copied" | "failed";

const RESET_AFTER_MS = 2500;

export interface CopyFieldProps {
  label: string;
  value: string;
  /** Extra context under the value, e.g. "Share this address with your research office." */
  help?: string;
  className?: string;
}

export function CopyField({ label, value, help, className }: CopyFieldProps): ReactElement {
  const [state, setState] = useState<CopyState>("idle");
  const valueId = useId();
  const helpId = useId();

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), RESET_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span id={`${valueId}-label`} className="text-sm font-medium text-ink">
        {label}
      </span>
      <div className="flex items-stretch gap-2">
        <output
          id={valueId}
          aria-labelledby={`${valueId}-label`}
          aria-describedby={help ? helpId : undefined}
          className="flex min-h-11 min-w-0 flex-1 items-center rounded-lg border border-line bg-sunken px-3 py-2 font-mono text-sm break-all text-ink select-all"
        >
          {value}
        </output>
        <button
          type="button"
          onClick={() => void copy()}
          aria-describedby={valueId}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:border-line-strong hover:bg-sunken"
        >
          {state === "copied" ? (
            <Check aria-hidden className="size-4 text-success" />
          ) : (
            <Copy aria-hidden className="size-4" />
          )}
          <span>{state === "copied" ? "Copied" : "Copy"}</span>
          <span className="sr-only"> {label}</span>
        </button>
      </div>
      {help && (
        <p id={helpId} className="text-sm text-muted">
          {help}
        </p>
      )}
      <p role="status" className={cn("text-sm", state === "failed" ? "text-danger" : "sr-only")}>
        {state === "copied" && `${label} copied.`}
        {state === "failed" && "Could not copy. Select the value and copy it manually."}
      </p>
    </div>
  );
}
