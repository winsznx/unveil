import { FlaskConical } from "lucide-react";
import type { ReactElement } from "react";

import { TESTNET_NOTICE } from "@/lib/site";

export function TestnetBanner(): ReactElement {
  return (
    <div className="border-b border-warning/25 bg-warning-soft">
      <p className="mx-auto flex max-w-landing items-center gap-2 px-4 py-1.5 text-sm text-ink sm:px-6">
        <FlaskConical aria-hidden className="size-4 shrink-0 text-warning" />
        <span>{TESTNET_NOTICE}</span>
      </p>
    </div>
  );
}
