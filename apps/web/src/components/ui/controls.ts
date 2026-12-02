import { cn } from "@/lib/cn";

const CONTROL_BASE =
  "block w-full min-h-11 rounded-[10px] border bg-surface px-3.5 text-[0.9375rem] text-ink placeholder:text-muted " +
  "transition-colors duration-150 motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary " +
  "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted read-only:bg-sunken";

export function controlClasses(invalid: boolean | undefined, className?: string): string {
  return cn(
    CONTROL_BASE,
    invalid ? "border-danger" : "border-line-soft hover:border-line-strong",
    className,
  );
}
