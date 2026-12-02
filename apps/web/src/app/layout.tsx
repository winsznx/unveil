import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppProvider } from "@/lib/session";
import { SITE_DESCRIPTION } from "@/lib/site";
import { ibmPlexMono, instrumentSans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Unveil | Confidential invention disclosure", template: "%s | Unveil" },
  description: SITE_DESCRIPTION,
  referrer: "no-referrer",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#145B53", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${ibmPlexMono.variable}`}>
      <body>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
