"use client";

import { Button } from "@/components/ui/Button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-form space-y-4 px-4 py-16">
      <h1 className="text-3xl font-semibold">Something went wrong.</h1>
      <p className="text-muted">If you were submitting, check the disclosure status before retrying. Submissions are never broadcast twice automatically.</p>
      {error.digest && <p className="font-mono text-xs text-muted">Reference {error.digest}</p>}
      <div className="flex gap-3">
        <Button onClick={reset}>Retry</Button>
        <a className="inline-flex min-h-11 items-center px-3 text-primary underline" href="/">Home</a>
      </div>
    </div>
  );
}
