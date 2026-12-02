import type { ReactElement } from "react";

export const MAIN_CONTENT_ID = "main-content";

export function SkipLink(): ReactElement {
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className="sr-only z-50 rounded-lg bg-primary px-4 py-3 font-medium text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Skip to content
    </a>
  );
}
