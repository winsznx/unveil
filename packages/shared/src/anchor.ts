import { ANCHOR_CODES, type AnchoredAction } from "./constants.ts";

const MEMO = /^unveil:v1:(sub|ack|grant|roster|link|root):([0-9a-f]{64})$/;

export function anchorMemo(action: AnchoredAction, signedEventDigest: string): string {
  return `unveil:v1:${ANCHOR_CODES[action]}:${signedEventDigest}`;
}

export function parseAnchorMemo(memo: string): { code: string; digest: string } | undefined {
  const m = MEMO.exec(memo);
  return m ? { code: m[1] as string, digest: m[2] as string } : undefined;
}
