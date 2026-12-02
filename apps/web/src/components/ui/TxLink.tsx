import { ExternalLink } from "lucide-react";
import type { ReactElement } from "react";

import { EXPLORER_TX_URL } from "@unveil/shared";

import { cn } from "@/lib/cn";

export function shortenHash(hash: string, head = 8, tail = 6): string {
  if (hash.length <= head + tail + 1) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export function explorerTxUrl(hash: string): string {
  return `${EXPLORER_TX_URL}${encodeURIComponent(hash)}`;
}

export interface TxLinkProps {
  hash: string;
  /** Visible prefix such as "Submission"; the hash is always shown. */
  label?: string;
  className?: string;
}

export function TxLink({ hash, label, className }: TxLinkProps): ReactElement {
  const short = shortenHash(hash);
  return (
    <a
      href={explorerTxUrl(hash)}
      target="_blank"
      rel="noopener noreferrer"
      title={hash}
      aria-label={`${label ? `${label}, ` : ""}transaction ${short}, opens the QoreChain explorer in a new tab`}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary sm:min-h-0",
        className,
      )}
    >
      {label && <span className="font-sans">{label}</span>}
      <span className="font-mono font-tabular">{short}</span>
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
    </a>
  );
}
