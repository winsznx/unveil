export const SITE_NAME = "Unveil";
export const SITE_DESCRIPTION =
  "Submit unpublished inventions to your institution with post-quantum encryption and verifiable receipts for every version.";
export const SOURCE_URL = "https://github.com/winsznx/unveil";
export const SECURITY_ADVISORY_URL = "https://github.com/winsznx/unveil/security";
export const FAUCET_URL = "https://dashboard.qorechain.io/faucet";
export const TESTNET_NOTICE = "Diana testnet. Use public or synthetic sample material only.";

export interface FooterLink {
  href: string;
  label: string;
  external?: boolean;
}

export const FOOTER_LINKS: readonly FooterLink[] = [
  { href: "/security", label: "Security" },
  { href: "/privacy", label: "Privacy" },
  { href: "/docs", label: "Documentation" },
  { href: SOURCE_URL, label: "Source code", external: true },
  { href: "https://youtu.be/eRvWRMi7pY4", label: "Demo video", external: true },
  { href: "/status", label: "Network status" },
];

export interface NavLink {
  href: string;
  label: string;
}

export const PUBLIC_NAV: readonly NavLink[] = [
  { href: "/verify", label: "Verify a receipt" },
  { href: "/security", label: "Security" },
  { href: "/docs", label: "Documentation" },
  { href: "/status", label: "Status" },
];
