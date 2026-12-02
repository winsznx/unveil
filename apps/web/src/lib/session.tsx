"use client";

import { ApiClient, ClientApiError, signIn, type ClientEnv, type SessionView } from "@unveil/client";
import { openVault, sealVault, type VaultFile } from "@unveil/crypto";
import { accountFromMnemonic, newMnemonic, type DedicatedAccount } from "@unveil/qorechain";
import { DEFAULT_REST } from "@unveil/shared";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { connectQorex, qorexSign } from "./qorex";
import { loadVault, rememberPending, storeVault } from "./vault-store";

const LOCK_AFTER_MS = 10 * 60 * 1000;

interface AppState {
  env: ClientEnv;
  session: SessionView | null | undefined;
  account: DedicatedAccount | null;
  vault: VaultFile | null | undefined;
  refresh: () => Promise<SessionView | null>;
  signInWithQorex: () => Promise<SessionView>;
  signOut: () => Promise<void>;
  createAccount: (passphrase: string) => Promise<{ account: DedicatedAccount; vault: VaultFile }>;
  restoreAccount: (vault: VaultFile, passphrase: string) => Promise<DedicatedAccount>;
  unlock: (passphrase: string) => Promise<DedicatedAccount>;
  lock: () => void;
  replaceAccount: (account: DedicatedAccount, passphrase: string) => Promise<VaultFile>;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const env = useMemo<ClientEnv>(
    () => ({
      api: new ApiClient({ baseUrl: "" }),
      origin: typeof window === "undefined" ? "" : window.location.origin,
      rest: DEFAULT_REST,
      directUploadBase: process.env.NEXT_PUBLIC_API_DIRECT_ORIGIN || undefined,
      onPending: (p) => rememberPending(p.operationId, p),
    }),
    [],
  );
  const [session, setSession] = useState<SessionView | null | undefined>(undefined);
  const [account, setAccount] = useState<DedicatedAccount | null>(null);
  const [vault, setVault] = useState<VaultFile | null | undefined>(undefined);
  const lastActivity = useRef(Date.now());

  const refresh = useCallback(async () => {
    try {
      const s = await env.api.get<SessionView>("/auth/session");
      setSession(s);
      setVault((await loadVault(s.qorexAddress)) ?? null);
      return s;
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401) {
        setSession(null);
        setAccount(null);
        return null;
      }
      throw err;
    }
  }, [env]);

  useEffect(() => {
    void refresh().catch(() => setSession(null));
  }, [refresh]);

  const lock = useCallback(() => setAccount(null), []);

  useEffect(() => {
    if (!account) return;
    const bump = () => (lastActivity.current = Date.now());
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current > LOCK_AFTER_MS) setAccount(null);
    }, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
    };
  }, [account]);

  const signInWithQorex = useCallback(async () => {
    const address = await connectQorex();
    const s = await signIn(env, address, qorexSign);
    setSession(s);
    setAccount(null);
    setVault((await loadVault(s.qorexAddress)) ?? null);
    return s;
  }, [env]);

  const signOut = useCallback(async () => {
    try {
      await env.api.del("/auth/session");
    } finally {
      setAccount(null);
      setSession(null);
    }
  }, [env]);

  const requireSession = useCallback(() => {
    if (!session) throw new Error("Sign in again to continue.");
    return session;
  }, [session]);

  const createAccount = useCallback(
    async (passphrase: string) => {
      const s = requireSession();
      const acct = accountFromMnemonic(newMnemonic());
      const v = await sealVault({ mnemonic: acct.mnemonic, sealIndexes: [0], address: acct.address, createdAt: new Date().toISOString() }, passphrase);
      await storeVault(s.qorexAddress, v);
      setVault(v);
      setAccount(acct);
      return { account: acct, vault: v };
    },
    [requireSession],
  );

  const restoreAccount = useCallback(
    async (v: VaultFile, passphrase: string) => {
      const s = requireSession();
      const secrets = await openVault(v, passphrase);
      const acct = accountFromMnemonic(secrets.mnemonic, secrets.sealIndexes);
      if (acct.address !== secrets.address) throw new Error("Backup address does not match its keys.");
      await storeVault(s.qorexAddress, v);
      setVault(v);
      setAccount(acct);
      return acct;
    },
    [requireSession],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      if (!vault) throw new Error("No encryption account on this device.");
      const secrets = await openVault(vault, passphrase);
      const acct = accountFromMnemonic(secrets.mnemonic, secrets.sealIndexes);
      lastActivity.current = Date.now();
      setAccount(acct);
      return acct;
    },
    [vault],
  );

  const replaceAccount = useCallback(
    async (acct: DedicatedAccount, passphrase: string) => {
      const s = requireSession();
      const v = await sealVault({ mnemonic: acct.mnemonic, sealIndexes: [...acct.sealKeys.keys()].sort((a, b) => a - b), address: acct.address, createdAt: new Date().toISOString() }, passphrase);
      await storeVault(s.qorexAddress, v);
      setVault(v);
      setAccount(acct);
      return v;
    },
    [requireSession],
  );

  const value: AppState = { env, session, account, vault, refresh, signInWithQorex, signOut, createAccount, restoreAccount, unlock, lock, replaceAccount };
  return <Ctx value={value}>{children}</Ctx>;
}

export function useApp(): AppState {
  const v = use(Ctx);
  if (!v) throw new Error("useApp must be used inside AppProvider");
  return v;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ClientApiError) return err.message;
  const m = (err as Error)?.message ?? String(err);
  const known: Record<string, string> = {
    ACCOUNT_NOT_FUNDED: "Not enough test QOR. Get test tokens for your encryption account first.",
    RECIPIENT_KEY_CHANGED: "The office changed a recipient key. Refresh the recipient list before submitting.",
    INTEGRITY_FAILED: "This version failed its integrity check. Do not rely on it.",
    NO_ACCESS: "You are assigned but do not have an encryption grant.",
  };
  for (const [k, text] of Object.entries(known)) if (m.includes(k)) return text;
  if (/insufficient funds|insufficient fee/i.test(m)) return known.ACCOUNT_NOT_FUNDED as string;
  return m;
}
