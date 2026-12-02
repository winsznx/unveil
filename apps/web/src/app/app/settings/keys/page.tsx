"use client";

import { Download, KeyRound, RefreshCw } from "lucide-react";
import { useId, useState } from "react";
import { publishCard } from "@unveil/client";
import { kemStatus, registerKemKey, waitForCommit, withSealIndex } from "@unveil/qorechain";
import { sha3Hex } from "@unveil/shared";
import { UnlockGate } from "@/components/app/UnlockGate";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { TxLink } from "@/components/ui/TxLink";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { fmtTime } from "@/lib/status";
import { downloadText } from "@/lib/vault-store";

interface Me {
  links: { id: string; dedicatedAddress: string; status: string; createdAt: string; retiredAt: string | null }[];
  cards: { id: string; cardDigest: string; kemFingerprint: string; status: string; kemRegisteredHeight: string; createdAt: string; address: string }[];
}

export default function KeysPage() {
  const { env, account, vault, replaceAccount, lock } = useApp();
  const uid = useId();
  const act = useAction();
  const me = useLoad<Me>(() => env.api.get("/accounts/me"), [env]);
  const chain = useLoad(account ? () => kemStatus(env.rest, account.address) : null, [account?.address, env.rest]);
  const [pass, setPass] = useState("");
  const [rotTx, setRotTx] = useState<string | null>(null);
  const current = account?.sealKeys.get(account.currentSealIndex);
  const registryMatches = !!chain.data?.publicKey && !!current && sha3Hex(chain.data.publicKey) === sha3Hex(current.mlkemPublicKey);

  return (
    <div className="mx-auto max-w-form space-y-6">
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Keys and backup</h1>
        <p className="text-muted">Your encryption keys live only in an encrypted backup on this device and in files you download. There is no support reset.</p>
      </div>
      <Card title="Encrypted backup" titleAs="h2" description="Download it after every rotation. Old keys are required to open older versions.">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Download aria-hidden />} disabled={!vault} onClick={() => vault && downloadText(`unveil-key-backup-${vault.address.slice(0, 12)}.json`, JSON.stringify(vault, null, 2))}>
            Download encrypted backup
          </Button>
          {account && <Button variant="ghost" onClick={lock}>Lock keys now</Button>}
        </div>
        {!vault && <Alert tone="warning" title="No backup has been verified.">This device has no key backup.</Alert>}
      </Card>
      <UnlockGate reason="Unlock to see key details or rotate your encryption key.">
        <Card title="Current encryption key" titleAs="h2">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-muted">Encryption account</dt><dd className="break-all font-mono text-xs">{account?.address}</dd></div>
            <div><dt className="text-muted">Seal key index</dt><dd className="tabular-nums">{account?.currentSealIndex}</dd></div>
            <div><dt className="text-muted">Registry ML-KEM-1024 fingerprint</dt><dd className="break-all font-mono text-xs">{chain.data?.publicKey ? sha3Hex(chain.data.publicKey) : "Checking the registered key."}</dd></div>
            <div><dt className="text-muted">Registry status</dt><dd>{chain.loading ? "Checking" : registryMatches ? <Badge tone="success">Recipient key verified</Badge> : <Badge tone="danger">Registry key differs from this device's current key</Badge>}</dd></div>
          </dl>
        </Card>
        <Card title="Rotate encryption key" titleAs="h2" description="Keep your previous backup to open earlier disclosures. New submissions to you use the new key once the office roster carries your new card.">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void act.run(async (p) => {
                if (!account) return;
                const next = withSealIndex(account, account.currentSealIndex + 1);
                await replaceAccount(next, pass);
                p("Transaction sent. Waiting for confirmation on Diana.");
                const r = await registerKemKey(env.rest, next);
                setRotTx(r.txhash);
                await waitForCommit(env.rest, r.txhash);
                await publishCard(env, next);
                p("Rotated. Download your updated backup.");
                setPass("");
                await Promise.all([me.reload(), chain.reload()]);
              });
            }}
          >
            <Field id={`${uid}-p`} label="Backup passphrase" help="Re-encrypts your backup with the new key index included.">
              {(c) => <Input {...c} type="password" value={pass} onChange={(e) => setPass(e.target.value)} required minLength={12} />}
            </Field>
            <Button type="submit" icon={<RefreshCw aria-hidden />} loading={act.busy} loadingLabel="Rotating">Rotate encryption key</Button>
            {rotTx && <TxLink hash={rotTx} />}
            <LiveRegion message={act.status} visible />
            {act.error && <Alert tone="danger">{act.error}</Alert>}
          </form>
        </Card>
      </UnlockGate>
      <Card title="Recipient card history" titleAs="h2">
        <ul className="divide-y divide-line">
          {me.data?.cards.map((c) => (
            <li key={c.id} className="space-y-1 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <KeyRound aria-hidden className="size-4 text-muted" />
                <Badge tone={c.status === "current" ? "success" : "neutral"}>{c.status === "current" ? "Current" : "Retired"}</Badge>
                <span className="text-xs text-muted tabular-nums">registered at height {c.kemRegisteredHeight} · {fmtTime(c.createdAt)}</span>
              </div>
              <p className="break-all font-mono text-xs text-muted">{c.kemFingerprint}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
