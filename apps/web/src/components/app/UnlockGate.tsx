"use client";

import { KeyRound, Lock } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { errorMessage, useApp } from "@/lib/session";

/** Renders children only while the local encryption account is unlocked in memory. */
export function UnlockGate({ children, reason }: { children: ReactNode; reason: string }) {
  const { account, vault, unlock } = useApp();
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  if (account) return <>{children}</>;
  if (vault === undefined) return null;
  if (vault === null) {
    return (
      <Alert tone="warning" title="Your encryption account is not ready.">
        <p>
          This device has no Unveil key backup for your QoreX account. <Link className="font-medium underline" href="/setup/account">Set up or restore your encryption account</Link>.
        </p>
      </Alert>
    );
  }
  return (
    <Card title="Unlock your local key" titleAs="h2" description={reason}>
      <form
        className="flex flex-col gap-4 sm:flex-row sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await unlock(passphrase);
            setPassphrase("");
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field id={`${id}-pass`} label="Backup passphrase" error={error ?? undefined} className="flex-1">
          {(c) => <Input {...c} type="password" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} required />}
        </Field>
        <Button type="submit" loading={busy} loadingLabel="Unlocking" icon={<KeyRound aria-hidden />}>
          Unlock
        </Button>
      </form>
      <p className="mt-3 flex items-center gap-2 text-xs text-muted">
        <Lock aria-hidden className="size-3.5" /> Keys stay in this tab's memory and lock after 10 minutes without activity.
      </p>
    </Card>
  );
}
