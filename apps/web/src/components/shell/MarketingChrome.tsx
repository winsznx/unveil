import Link from "next/link";
import type { ReactElement } from "react";
import { Logo } from "@/components/brand/Logo";
import { FOOTER_LINKS, SOURCE_URL } from "@/lib/site";

export function MarketingHeader(): ReactElement {
  return (
  <header className="m-header">
    <div className="m-container m-header-inner">
      <Link href="/" aria-label="Unveil home" className="m-logo">
        <Logo />
      </Link>
      <nav aria-label="Main navigation">
        <a href="/#how">How it works</a>
        <a href="/#workspaces">Workspaces</a>
        <a href="/#security">Security</a>
        <Link href="/verify">Verify a receipt</Link>
      </nav>
      <div className="m-header-actions">
        <Link href="/connect" className="m-login">Sign in</Link>
        <Link href="/connect" className="m-button">Start a disclosure</Link>
      </div>
    </div>
  </header>
  );
}

export function MarketingFooter(): ReactElement {
  return (
  <footer className="m-footer m-container">
    <div className="m-footer-grid">
      <div>
        <Link href="/" className="m-logo" aria-label="Unveil home"><Logo /></Link>
        <p>
          Confidential invention disclosure.
          <br />
          Every version encrypted, every receipt checkable.
        </p>
      </div>
      <div>
        <h3>Product</h3>
        <Link href="/connect">Start a disclosure</Link>
        <Link href="/verify">Verify a receipt</Link>
        <Link href="/demo">Live evidence</Link>
      </div>
      <div>
        <h3>Learn</h3>
        {FOOTER_LINKS.filter((l) => ["/security", "/privacy", "/docs"].includes(l.href)).map((l) => (
          <Link key={l.href} href={l.href}>{l.label}</Link>
        ))}
      </div>
      <div>
        <h3>Project</h3>
        <a href={SOURCE_URL} rel="noopener noreferrer">Source code</a>
        <a href="https://youtu.be/eRvWRMi7pY4" rel="noopener noreferrer">Demo video</a>
        <Link href="/status">Network status</Link>
      </div>
    </div>
    <div className="m-footer-bottom">
      <span>Diana testnet demonstration</span>
      <span>An acknowledgement confirms receipt of an exact version, not patent ownership.</span>
    </div>
  </footer>
  );
}
