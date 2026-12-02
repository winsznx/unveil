"use client";

import { Wallet } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { PublicPage } from "@/components/shell/PublicPage";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { qorexAvailable } from "@/lib/qorex";
import { errorMessage, useApp } from "@/lib/session";

const SAFE_NEXT = /^\/(app|setup)(\/[A-Za-z0-9/_-]*)?$/;

function ConnectInner() {
  const { session, signInWithQorex } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const path = params.get("path") === "office" ? "office" : "researcher";
  const next = params.get("next");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hasWallet, setHasWallet] = useState<boolean | null>(null);

  useEffect(() => {
    const check = () => setHasWallet(qorexAvailable());
    check();
    const t = window.setTimeout(check, 800);
    return () => window.clearTimeout(t);
  }, []);

  function destination(linked: boolean) {
    if (!linked) return `/setup/account?path=${path}`;
    if (next && SAFE_NEXT.test(next)) return next;
    return path === "office" ? "/app/office/setup" : "/app";
  }

  return (
    <div className="mx-auto max-w-form space-y-6">
      <div className="space-y-2">
        <span className="m-eyebrow"><span className="m-small-mark" aria-hidden="true">✳</span>{path === "office" ? "Office workspace" : "Researcher workspace"}</span>
        <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem] text-ink">Connect QoreX</h1>
        <p className="text-muted">
          Sign in with your QoreX account on Diana testnet. Unveil asks for one message signature to prove you control the account. It never asks for your recovery phrase.
        </p>
      </div>
      {session && (
        <Alert tone="success" title="You are signed in.">
          <p className="font-mono text-sm break-all">{session.qorexAddress}</p>
          <div className="mt-3">
            <Button onClick={() => router.push(destination(session.link?.status === "active"))}>Continue</Button>
          </div>
        </Alert>
      )}
      <Card title="Sign in" titleAs="h2" description="Your sign-in is checked against the ML-DSA-87 and classical keys registered for your account on Diana.">
        {hasWallet === false && (
          <Alert tone="warning" title="Open QoreX to connect.">
            <p>Install the QoreX extension, or open this page in the QoreX mobile browser with testnet enabled. QoreX does not support WalletConnect.</p>
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button
            icon={<Wallet aria-hidden />}
            loading={busy}
            loadingLabel="Waiting for your wallet approval"
            onClick={async () => {
              setBusy(true);
              setError(null);
              setStatus("Waiting for your wallet approval.");
              try {
                const s = await signInWithQorex();
                setStatus("Signed in.");
                router.push(destination(s.link?.status === "active"));
              } catch (err) {
                setError(errorMessage(err));
                setStatus("");
              } finally {
                setBusy(false);
              }
            }}
          >
            Connect QoreX and sign in
          </Button>
        </div>
        <LiveRegion message={status} />
        {error && (
          <div className="mt-4">
            <Alert tone="danger" title="Sign-in did not complete.">
              {error}
            </Alert>
          </div>
        )}
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Researchers" titleAs="h3" description="Prepare a disclosure, encrypt it on your device and track each version's acknowledgement." />
        <Card title="Research offices" titleAs="h3" description="Create an office, publish a signed roster of reviewers and acknowledge exact versions." />
      </div>
    </div>
  );
}

export default function ConnectPage() {
  return (
    <PublicPage width="form">
      <Suspense>
        <ConnectInner />
      </Suspense>
    </PublicPage>
  );
}
