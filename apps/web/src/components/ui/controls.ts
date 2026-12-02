import { cn } from "@/lib/cn";

const CONTROL_BASE =
  "block w-full rounded-lg border bg-surface px-3 text-base text-ink placeholder:text-muted " +
  "transition-colors duration-150 motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary " +
  "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted read-only:bg-sunken";

export function controlClasses(invalid: boolean | undefined, className?: string): string {
  return cn(
    CONTROL_BASE,
    invalid ? "border-danger" : "border-line-strong hover:border-ink",
    className,
  );
}
