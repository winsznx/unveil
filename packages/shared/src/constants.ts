export const CHAIN_ID = "qorechain-diana" as const;
export const MAINNET_CHAIN_ID = "qorechain-vladi" as const;
export const DEFAULT_REST = "https://api-testnet.qore.host";
export const DEFAULT_SECONDARY_REST = "https://api-testnet-2.qore.host";
export const DEFAULT_RPC = "https://rpc-testnet.qore.host";
export const EXPLORER_TX_URL = "https://explore.qore.network/tx/";
export const FEE_DENOM = "uqor";

export const SEAL_PURPOSE = {
  disclosure: "unveil-disclosure-v1",
  draft: "unveil-draft-v1",
  feedback: "unveil-feedback-v1",
} as const;

export const LIMITS = {
  maxFiles: 10,
  maxFileBytes: 20 * 1024 * 1024,
  maxRawBytes: 40 * 1024 * 1024,
  maxPackageBytes: 42 * 1024 * 1024,
  maxEnvelopeBytes: 44 * 1024 * 1024,
  maxRecipients: 16,
  maxStatementBytes: 4096,
  maxReceiptBytes: 5 * 1024 * 1024,
  maxRosterHistory: 100,
  maxGrantDepth: 32,
  maxFileNameLength: 180,
} as const;

export const ALLOWED_MIME = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

export const ANCHOR_CODES = {
  submission: "sub",
  acknowledgement: "ack",
  grant: "grant",
  roster: "roster",
  "account-link": "link",
  "office-root": "root",
} as const;
export type AnchoredAction = keyof typeof ANCHOR_CODES;

export const CARD_MAX_AGE_DAYS = 90;
export const CARD_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
