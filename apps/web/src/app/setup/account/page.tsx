"use client";

import { CheckCircle2, Circle, Download, ExternalLink, RefreshCw, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { isQorexRejection, qorexSignAndBroadcast } from "@qorechain/wallet-adapter";
import { linkAccount, publishCard } from "@unveil/client";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import { parseVaultFile } from "@unveil/crypto";
import { accountState, balance, kemStatus, pqStatus, registerKemKey, registerPqKey, waitForCommit } from "@unveil/qorechain";
import { CHAIN_ID, FEE_DENOM, toHex } from "@unveil/shared";
import { PublicPage } from "@/components/shell/PublicPage";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CopyField } from "@/components/ui/CopyField";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { TxLink } from "@/components/ui/TxLink";
import { UnlockGate } from "@/components/app/UnlockGate";
import { qorexSign } from "@/lib/qorex";
import { FAUCET_URL } from "@/lib/site";
import { errorMessage, useApp } from "@/lib/session";
import { downloadText } from "@/lib/vault-store";

const MIN_BALANCE = 500_000n;

interface ChainStatus {
  funded: boolean;
  balance: bigint;
  pq: boolean;
  kem: boolean;
}

function Step({ done, title, children }: { done: boolean; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3 border-b border-line py-4 last:border-b-0">
      {done ? <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-success" /> : <Circle aria-hidden className="mt-0.5 size-5 shrink-0 text-line-strong" />}
      <div className="min-w-0 flex-1 space-y-2">
        <p className="font-medium text-ink">
          {title}
          <span className="sr-only">{done ? " (complete)" : " (not complete)"}</span>
        </p>
        {children}
      </div>
    </li>
  );
}

function CreateOrRestore() {
  const { createAccount, restoreAccount, session } = useApp();
  const [mode, setMode] = useState<"create" | "restore">("create");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <Card title="Create your encryption account" titleAs="h2" description="Unveil creates a separate testnet account on this device for encryption keys and signing. It is not your QoreX wallet, and its keys never leave this device unencrypted.">
      <div role="radiogroup" aria-label="Setup method" className="mb-4 flex gap-2">
        <Button variant={mode === "create" ? "primary" : "secondary"} size="sm" role="radio" aria-checked={mode === "create"} onClick={() => setMode("create")}>
          Create a new account
        </Button>
        <Button variant={mode === "restore" ? "primary" : "secondary"} size="sm" role="radio" aria-checked={mode === "restore"} onClick={() => setMode("restore")}>
          Restore from backup
        </Button>
      </div>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (mode === "create" && pass !== confirm) return setError("The passphrases do not match.");
          setBusy(true);
          try {
            if (mode === "create") {
              const { vault } = await createAccount(pass);
              downloadText(`unveil-key-backup-${vault.address.slice(0, 12)}.json`, JSON.stringify(vault, null, 2));
            } else {
              if (!file) throw new Error("Select your backup file.");
              await restoreAccount(parseVaultFile(await file.text()), pass);
            }
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {mode === "restore" && (
          <Field id={`${id}-file`} label="Backup file" help="The unveil-key-backup JSON file you downloaded earlier.">
            {(c) => <Input {...c} type="file" accept="application/json,.json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />}
          </Field>
        )}
        <Field id={`${id}-pass`} label="Backup passphrase" help="At least 12 characters. A few unrelated words work well. There is no reset: without it, your keys and disclosures cannot be recovered.">
          {(c) => <Input {...c} type="password" autoComplete={mode === "create" ? "new-password" : "current-password"} minLength={12} value={pass} onChange={(e) => setPass(e.target.value)} required />}
        </Field>
        {mode === "create" && (
          <Field id={`${id}-confirm`} label="Confirm passphrase">
            {(c) => <Input {...c} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />}
          </Field>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" loading={busy} loadingLabel={mode === "create" ? "Creating keys" : "Restoring"} icon={mode === "create" ? <Download aria-hidden /> : <Upload aria-hidden />}>
          {mode === "create" ? "Create account and download backup" : "Restore account"}
        </Button>
        <p className="text-xs text-muted">Signed in as {session?.qorexAddress}. Never import your QoreX recovery phrase here.</p>
      </form>
    </Card>
  );
}

function Checklist() {
  const app = useApp();
  const { env, account, session, refresh, vault } = app;
  const router = useRouter();
  const [chain, setChain] = useState<ChainStatus | null>(null);
  const [hasCard, setHasCard] = useState(false);
  const [backupVerified, setBackupVerified] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [txs, setTxs] = useState<Record<string, string>>({});
  const [verifyFile, setVerifyFile] = useState<File | null>(null);
  const [verifyPass, setVerifyPass] = useState("");
  const id = useId();

  const check = useCallback(async () => {
    if (!account) return;
    setStatus("Checking the registered key.");
    try {
      const [st, bal, pq, kem] = await Promise.all([
        accountState(env.rest, account.address),
        balance(env.rest, account.address),
        pqStatus(env.rest, account.address),
        kemStatus(env.rest, account.address),
      ]);
      const cur = account.sealKeys.get(account.currentSealIndex);
      setChain({ funded: st.exists, balance: bal, pq: pq.registered, kem: !!kem.publicKey && !!cur && toHex(kem.publicKey) === toHex(cur.mlkemPublicKey) });
      const me = await env.api.get<{ cards: { status: string; address: string }[] }>("/accounts/me");
      setHasCard(me.cards.some((c) => c.status === "current" && c.address === account.address));
      setStatus("");
    } catch (err) {
      setError(errorMessage(err));
      setStatus("");
    }
  }, [account, env]);

  useEffect(() => {
    void check();
  }, [check]);

  if (!account || !session) return null;
  const linked = session.link?.status === "active" && session.link.dedicatedAddress === account.address;
  const linkedElsewhere = session.link && session.link.status === "active" && session.link.dedicatedAddress !== account.address;

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
      await check();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
      setStatus("");
    }
  }

  const ready = !!chain && chain.pq && chain.kem && linked && hasCard;

  return (
    <Card title="Encryption account checklist" titleAs="h2" description="Every step below is a real Diana transaction or a check against chain state.">
      {linkedElsewhere && (
        <Alert tone="warning" title="Account link could not be verified.">
          Your QoreX account is linked to {session.link?.dedicatedAddress}. Restore that account's backup instead.
        </Alert>
      )}
      <ol className="mt-2">
        <Step done title="Encryption account created on this device">
          <CopyField label="Encryption account address" value={account.address} />
        </Step>
        <Step done={backupVerified} title="Backup verified">
          <p className="text-sm text-muted">Select the backup you downloaded and enter its passphrase. This proves the file restores this exact account before you rely on it.</p>
          {!backupVerified && (
            <form
              className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                void act("verify", async () => {
                  if (!verifyFile) throw new Error("Select your backup file.");
                  const parsed = parseVaultFile(await verifyFile.text());
                  const { openVault } = await import("@unveil/crypto");
                  const secrets = await openVault(parsed, verifyPass);
                  if (secrets.address !== account.address) throw new Error("This backup belongs to a different account.");
                  setBackupVerified(true);
                });
              }}
            >
              <Field id={`${id}-vf`} label="Backup file">
                {(c) => <Input {...c} type="file" accept=".json" onChange={(e) => setVerifyFile(e.target.files?.[0] ?? null)} />}
              </Field>
              <Field id={`${id}-vp`} label="Passphrase">
                {(c) => <Input {...c} type="password" value={verifyPass} onChange={(e) => setVerifyPass(e.target.value)} />}
              </Field>
              <Button type="submit" variant="secondary" loading={busy === "verify"}>Verify backup</Button>
            </form>
          )}
          {vault && !backupVerified && (
            <Button variant="ghost" size="sm" icon={<Download aria-hidden />} onClick={() => downloadText(`unveil-key-backup-${account.address.slice(0, 12)}.json`, JSON.stringify(vault, null, 2))}>
              Download backup again
            </Button>
          )}
        </Step>
        <Step done={!!chain?.funded && (chain?.balance ?? 0n) >= MIN_BALANCE} title="Fund with test QOR">
          <p className="text-sm text-muted">
            Fund the encryption account with a hybrid-signed transfer from your QoreX account, or send test QOR from the faucet. Current balance:{" "}
            <span className="tabular-nums font-medium text-ink">{chain ? `${(Number(chain.balance) / 1e6).toFixed(3)} QOR` : "checking"}</span>
          </p>
          {txs.fund && <TxLink hash={txs.fund} />}
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-sunken" href={FAUCET_URL} target="_blank" rel="noopener noreferrer">
              Get test tokens <ExternalLink aria-hidden className="size-4" />
            </a>
            <Button
              size="sm"
              loading={busy === "fund"}
              loadingLabel="Waiting for QoreX"
              onClick={() =>
                void act("fund", async () => {
                  setStatus("Approve the transfer in QoreX.");
                  try {
                    const res = await qorexSignAndBroadcast({
                      chainId: CHAIN_ID,
                      messages: [
                        {
                          typeUrl: "/cosmos.bank.v1beta1.MsgSend",
                          value: MsgSend.encode({ fromAddress: session.qorexAddress, toAddress: account.address, amount: [{ denom: FEE_DENOM, amount: "2000000" }] }).finish(),
                        },
                      ],
                      memo: "Unveil: fund encryption account",
                    });
                    if (res.code !== 0) throw new Error(`QoreX transfer refused with code ${res.code}.`);
                    setTxs((t) => ({ ...t, fund: res.txHash }));
                    setStatus("Transaction sent. Waiting for confirmation on Diana.");
                    await waitForCommit(env.rest, res.txHash);
                  } catch (err) {
                    if (isQorexRejection(err)) throw new Error("Transfer declined in QoreX. Nothing was sent.");
                    throw err;
                  }
                })
              }
            >
              Fund 2 QOR from QoreX
            </Button>
            <Button variant="secondary" size="sm" icon={<RefreshCw aria-hidden />} onClick={() => void check()}>
              Check balance
            </Button>
          </div>
        </Step>
        <Step done={!!chain?.pq} title="Register the ML-DSA-87 account key">
          <p className="text-sm text-muted">Signed with the classical key by design: this is the documented enrollment exemption. Afterwards every transaction from this account carries a hybrid signature.</p>
          {txs.pq && <TxLink hash={txs.pq} />}
          {!chain?.pq && (
            <Button
              disabled={!chain?.funded}
              loading={busy === "pq"}
              loadingLabel="Registering"
              onClick={() =>
                void act("pq", async () => {
                  setStatus("Transaction sent. Waiting for confirmation on Diana.");
                  const r = await registerPqKey(env.rest, account);
                  setTxs((t) => ({ ...t, pq: r.txhash }));
                  await waitForCommit(env.rest, r.txhash);
                })
              }
            >
              Register ML-DSA-87 key
            </Button>
          )}
        </Step>
        <Step done={!!chain?.kem} title="Register the ML-KEM-1024 recipient key">
          <p className="text-sm text-muted">Publishes your encryption key in the QoreChain KEM registry so senders can encrypt to you.</p>
          {txs.kem && <TxLink hash={txs.kem} />}
          {!chain?.kem && (
            <Button
              disabled={!chain?.pq}
              loading={busy === "kem"}
              loadingLabel="Registering"
              onClick={() =>
                void act("kem", async () => {
                  setStatus("Transaction sent. Waiting for confirmation on Diana.");
                  const r = await registerKemKey(env.rest, account);
                  setTxs((t) => ({ ...t, kem: r.txhash }));
                  await waitForCommit(env.rest, r.txhash);
                })
              }
            >
              Register ML-KEM-1024 key
            </Button>
          )}
        </Step>
        <Step done={linked} title="Link to your QoreX account">
          <p className="text-sm text-muted">Both accounts sign the same link statement: QoreX in your wallet, the encryption account on this device. The link is anchored on Diana.</p>
          {!linked && !linkedElsewhere && (
            <Button
              disabled={!chain?.kem}
              loading={busy === "link"}
              loadingLabel="Linking"
              onClick={() =>
                void act("link", async () => {
                  const op = await linkAccount(env, session.qorexAddress, qorexSign, account, setStatus);
                  if (op.txHash) setTxs((t) => ({ ...t, link: op.txHash as string }));
                  if (op.state !== "finalized") throw new Error(op.state === "pending" ? "Transaction sent. Waiting for confirmation on Diana. Check again in a moment." : `Link ${op.state}: ${op.lastError ?? ""}`);
                  await refresh();
                })
              }
            >
              Link accounts
            </Button>
          )}
          {txs.link && <TxLink hash={txs.link} />}
        </Step>
        <Step done={hasCard} title="Publish a signed recipient card">
          <p className="text-sm text-muted">The card binds your X25519 key to the registered ML-KEM-1024 key, signed under both account keys. Offices use it to encrypt to you in hybrid mode.</p>
          {!hasCard && (
            <Button
              disabled={!linked}
              loading={busy === "card"}
              onClick={() =>
                void act("card", async () => {
                  await publishCard(env, account);
                })
              }
            >
              Publish recipient card
            </Button>
          )}
        </Step>
      </ol>
      <LiveRegion message={status} visible />
      {error && <Alert tone="danger" title="That step did not complete.">{error}</Alert>}
      {ready && (
        <Alert tone="success" title="Recipient key verified.">
          <p>Your encryption account is ready.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => router.push("/app")}>Go to your workspace</Button>
            <Link className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-primary underline" href="/app/office/setup">
              Set up a research office
            </Link>
          </div>
        </Alert>
      )}
    </Card>
  );
}

export default function SetupAccountPage() {
  const { session, vault, account } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (session === null) router.replace("/connect");
  }, [session, router]);
  return (
    <PublicPage width="form">
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem] text-ink">Set up your encryption account</h1>
          <p className="text-muted">QoreX cannot register encryption keys for websites, so Unveil uses a dedicated account that only you hold, linked to your QoreX identity with two signatures.</p>
        </div>
        {vault === null && <CreateOrRestore />}
        {vault && !account && <UnlockGate reason="Unlock to continue setting up your encryption account."><span /></UnlockGate>}
        {account && <Checklist />}
      </div>
    </PublicPage>
  );
}
