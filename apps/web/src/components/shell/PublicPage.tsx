import type { ReactElement, ReactNode } from "react";
import "@/app/marketing.css";
import { MarketingFooter, MarketingHeader } from "./MarketingChrome";
import { MAIN_CONTENT_ID, SkipLink } from "./SkipLink";
import { TestnetBanner } from "./TestnetBanner";

const WIDTH = { landing: "max-w-[1200px]", form: "max-w-[880px]", prose: "max-w-[760px]" } as const;

/** Public pages share the landing's header, footer, type and spacing. */
export function PublicPage({ children, width = "landing" }: { children: ReactNode; width?: keyof typeof WIDTH }): ReactElement {
  return (
    <div className="marketing-site flex min-h-screen flex-col">
      <SkipLink />
      <TestnetBanner />
      <MarketingHeader />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className={`mx-auto w-full flex-1 px-6 pb-24 pt-16 sm:pt-20 ${WIDTH[width]}`}>
        {children}
      </main>
      <MarketingFooter />
    </div>
  );
}
