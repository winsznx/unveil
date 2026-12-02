import type { ReactElement, ReactNode } from "react";
import { PublicFooter } from "./PublicFooter";
import { PublicHeader } from "./PublicHeader";
import { MAIN_CONTENT_ID } from "./SkipLink";

export function PublicPage({ children, width = "landing" }: { children: ReactNode; width?: "landing" | "form" | "prose" }): ReactElement {
  const max = width === "landing" ? "max-w-landing" : width === "form" ? "max-w-form" : "max-w-prose";
  return (
    <div className="flex min-h-screen flex-col">
      <PublicHeader />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className={`mx-auto w-full flex-1 px-4 py-10 sm:px-6 ${max}`}>
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
