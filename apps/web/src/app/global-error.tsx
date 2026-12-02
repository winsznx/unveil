"use client";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "4rem 1.5rem", color: "#14232E" }}>
        <h1>Something went wrong.</h1>
        <p>If you were submitting, check the disclosure status before retrying.</p>
        {error.digest && <p style={{ fontFamily: "monospace", fontSize: 12 }}>Reference {error.digest}</p>}
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 16px" }}>Retry</button>
      </body>
    </html>
  );
}
