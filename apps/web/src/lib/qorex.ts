import type { MessageSignature } from "@qorechain/qoresign";
import { CHAIN_ID } from "@unveil/shared";

interface QorexNative {
  capabilities: string[];
  enable(chainId: string): Promise<void>;
  getKey(chainId: string): Promise<{ bech32Address: string; name?: string }>;
  signArbitrary(chainId: string, signer: string, data: string | Uint8Array): Promise<MessageSignature>;
}

declare global {
  interface Window {
    qorex?: { native?: QorexNative };
  }
}

export class QorexError extends Error {
  constructor(
    readonly code: "NOT_INSTALLED" | "UNSUPPORTED" | "DECLINED" | "WRONG_NETWORK" | "LOCKED",
    message: string,
  ) {
    super(message);
    this.name = "QorexError";
  }
}

export const QOREX_MESSAGES: Record<QorexError["code"], string> = {
  NOT_INSTALLED: "Open QoreX to connect. Install the QoreX extension, or open this page in the QoreX mobile browser.",
  UNSUPPORTED: "This QoreX version cannot sign messages. Update QoreX and try again.",
  DECLINED: "Signature declined. Your session was not created.",
  WRONG_NETWORK: "Switch QoreX to Diana testnet.",
  LOCKED: "Unlock QoreX and try again.",
};

function provider(): QorexNative {
  const q = typeof window === "undefined" ? undefined : window.qorex?.native;
  if (!q) throw new QorexError("NOT_INSTALLED", QOREX_MESSAGES.NOT_INSTALLED);
  if (!q.capabilities?.includes("signArbitrary")) throw new QorexError("UNSUPPORTED", QOREX_MESSAGES.UNSUPPORTED);
  return q;
}

export const qorexAvailable = () => typeof window !== "undefined" && !!window.qorex?.native;

function classify(err: unknown): QorexError {
  const m = String((err as Error)?.message ?? err).toLowerCase();
  if (m.includes("reject") || m.includes("denied") || m.includes("declin") || m.includes("cancel")) return new QorexError("DECLINED", QOREX_MESSAGES.DECLINED);
  if (m.includes("chain") || m.includes("network")) return new QorexError("WRONG_NETWORK", QOREX_MESSAGES.WRONG_NETWORK);
  if (m.includes("lock")) return new QorexError("LOCKED", QOREX_MESSAGES.LOCKED);
  return new QorexError("DECLINED", QOREX_MESSAGES.DECLINED);
}

export async function connectQorex(): Promise<string> {
  const q = provider();
  try {
    await q.enable(CHAIN_ID);
    const key = await q.getKey(CHAIN_ID);
    return key.bech32Address;
  } catch (err) {
    throw classify(err);
  }
}

/** QoreX signs "qorechain-msg-v1|" + chainId + "|" + data and shows all of it to the user. */
export async function qorexSign(address: string, payload: string): Promise<MessageSignature> {
  const q = provider();
  try {
    const sig = await q.signArbitrary(CHAIN_ID, address, payload);
    if (sig.signatureType !== "ml-dsa-87-hybrid" || !sig.pq) throw new QorexError("UNSUPPORTED", "QoreX returned a classical-only signature. Register this account's ML-DSA-87 key in QoreX first.");
    return sig;
  } catch (err) {
    if (err instanceof QorexError) throw err;
    throw classify(err);
  }
}
