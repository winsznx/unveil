import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const isUrl = (v: string | undefined): v is string => !!v && /^https?:\/\/[^\s]+$/.test(v);
// Vercel returns sensitive variables as a placeholder during local prebuilt builds, so only real URLs count.
const API_INTERNAL_URL = [process.env.API_INTERNAL_URL, process.env.NEXT_PUBLIC_API_DIRECT_ORIGIN].find(isUrl) ?? "http://127.0.0.1:4000";
const IS_DEV = process.env.NODE_ENV === "development";

const API_DIRECT_ORIGIN = process.env.NEXT_PUBLIC_API_DIRECT_ORIGIN ?? "";

const CHAIN_ENDPOINTS = [
  "https://api-testnet.qore.host",
  "https://api-testnet-2.qore.host",
  "https://rpc-testnet.qore.host",
];

// 'unsafe-inline' on script-src is required because Next injects inline bootstrap
// scripts and we do not run nonce-issuing middleware. Replace with per-request
// nonces before handling real confidential material. 'unsafe-eval' is dev-only
// (React uses eval for call stack reconstruction in development).
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${IS_DEV ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${CHAIN_ENDPOINTS.join(" ")}${API_DIRECT_ORIGIN ? ` ${API_DIRECT_ORIGIN}` : ""}${IS_DEV ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."),
  poweredByHeader: false,
  transpilePackages: ["@unveil/shared", "@unveil/crypto", "@unveil/qorechain", "@unveil/receipts", "@unveil/client"],
  // Encrypted envelopes are up to 44 MiB and pass through the same-origin proxy.
  experimental: { proxyClientMaxBodySize: "46mb" },
  rewrites() {
    return Promise.resolve([
      { source: "/api/v1/:path*", destination: `${API_INTERNAL_URL}/api/v1/:path*` },
    ]);
  },
  headers() {
    return Promise.resolve([
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/app/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ]);
  },
};

export default nextConfig;
