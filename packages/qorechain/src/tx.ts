import { encodeSecp256k1Pubkey } from "@cosmjs/amino";
import { encodePubkey, makeAuthInfoBytes } from "@cosmjs/proto-signing";
import { buildRegisterKemKeyMessage, describeKemRegistryError } from "@qorechain/qoreseal";
import { MIN_GAS_PRICE_FLOOR_UQOR, fetchMinGasPriceUqor } from "@qorechain/sdk";
import { buildRegisterPqKeyMessage, signHybrid, type SignBytesVersion, type SigningMode } from "@qorechain/qoresign";
import { broadcastTx, simulateTx, submitWithSignBytesFallback } from "@qorechain/qoresign/network";
import { CHAIN_ID, FEE_DENOM } from "@unveil/shared";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import { SignMode } from "cosmjs-types/cosmos/tx/signing/v1beta1/signing";
import { TxBody } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { currentSealKeys, type DedicatedAccount } from "./account.ts";
import { accountState } from "./chain.ts";

interface EncodedAny {
  typeUrl: string;
  value: Uint8Array;
}

interface GasPrice {
  numerator: bigint;
  denominator: bigint;
}

function parseDecimal(value: string): GasPrice {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m) throw new Error(`UNEXPECTED_GAS_PRICE ${value}`);
  const frac = m[2] ?? "";
  return { numerator: BigInt(`${m[1]}${frac}`), denominator: 10n ** BigInt(frac.length) };
}

const gasPriceCache = new Map<string, { price: GasPrice; at: number }>();

/**
 * The fee rate the chain enforces now, read through the QoreChain SDK, so a
 * governance change to the minimum does not strand transactions. If the read
 * fails, the SDK's published floor is used, which is the documented minimum.
 */
async function gasPrice(rest: string): Promise<GasPrice> {
  const cached = gasPriceCache.get(rest);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.price;
  let price: GasPrice;
  try {
    price = parseDecimal(await fetchMinGasPriceUqor({ rest }));
  } catch {
    price = parseDecimal(MIN_GAS_PRICE_FLOOR_UQOR);
  }
  gasPriceCache.set(rest, { price, at: Date.now() });
  return price;
}

const feeFor = (gas: bigint, price: GasPrice): string => ((gas * price.numerator + price.denominator - 1n) / price.denominator).toString();
/** A fee ceiling so a bad simulation cannot drain a test account. */
const MAX_GAS = 2_000_000n;

export interface BroadcastOutcome {
  txhash: string;
  code: number;
  log: string;
  codespace: string;
  signBytesVersion?: SignBytesVersion;
}

export class TxRefusedError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly codespace: string,
  ) {
    super(message);
    this.name = "TxRefusedError";
  }
}

async function signAndSend(
  rest: string,
  account: DedicatedAccount,
  messages: EncodedAny[],
  memo: string,
  mode: SigningMode,
  onSigned?: (txBytes: Uint8Array) => void | Promise<void>,
): Promise<BroadcastOutcome> {
  const state = await accountState(rest, account.address);
  if (!state.exists) throw new Error("ACCOUNT_NOT_FUNDED");
  const bodyBytes = TxBody.encode(TxBody.fromPartial({ messages, memo })).finish();
  const price = await gasPrice(rest);
  const sign = (gas: bigint, signBytesVersion?: SignBytesVersion) =>
    signHybrid({
      chainId: CHAIN_ID,
      accountNumber: state.accountNumber,
      bodyBytes,
      authInfoBytes: makeAuthInfoBytes(
        [{ pubkey: encodePubkey(encodeSecp256k1Pubkey(account.classical.publicKey)), sequence: state.sequence }],
        [{ denom: FEE_DENOM, amount: feeFor(gas, price) }],
        Number(gas),
        undefined,
        undefined,
        SignMode.SIGN_MODE_DIRECT,
      ),
      classicalKey: account.classical,
      pqKey: account.pq,
      mode,
      ...(signBytesVersion ? { signBytesVersion } : {}),
    }).txBytes;
  const sim = await simulateTx({ rest, txBytes: sign(600_000n) });
  if (sim.suggestedGasLimit > MAX_GAS) throw new Error(`GAS_ABOVE_CEILING ${sim.suggestedGasLimit}`);
  const res =
    mode === "hybrid"
      ? await submitWithSignBytesFallback({
          rest,
          chainId: CHAIN_ID,
          sign: async (version) => {
            const bytes = sign(sim.suggestedGasLimit, version);
            await onSigned?.(bytes);
            return bytes;
          },
        })
      : await (async () => {
          const bytes = sign(sim.suggestedGasLimit);
          await onSigned?.(bytes);
          return broadcastTx({ rest, txBytes: bytes });
        })();
  if (res.code !== 0) {
    const described = describeKemRegistryError(res.codespace, res.code);
    throw new TxRefusedError(described ?? res.log, res.code, res.codespace);
  }
  return res;
}

export async function waitForCommit(rest: string, txhash: string, attempts = 40): Promise<{ height: string; code: number }> {
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(`${rest}/cosmos/tx/v1beta1/txs/${txhash}`);
    if (res.ok) {
      const body = (await res.json()) as { tx_response: { height: string; code: number } };
      return { height: body.tx_response.height, code: body.tx_response.code };
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`TX_NOT_COMMITTED ${txhash}`);
}

/** ML-DSA-87 enrollment is classical-signed by design (documented bootstrap exemption). */
export function registerPqKey(rest: string, account: DedicatedAccount): Promise<BroadcastOutcome> {
  const msg = buildRegisterPqKeyMessage({
    chainId: CHAIN_ID,
    account: account.address,
    pqKey: account.pq,
    classicalPublicKey: account.classical.publicKey,
  });
  return signAndSend(rest, account, [msg], "", "classicalOnly");
}

export function registerKemKey(rest: string, account: DedicatedAccount): Promise<BroadcastOutcome> {
  const msg = buildRegisterKemKeyMessage({
    sender: account.address,
    mlkemPublicKey: currentSealKeys(account).mlkemPublicKey,
  });
  return signAndSend(rest, account, [msg], "", "hybrid");
}

/**
 * Anchor a signed-event digest: a hybrid-signed 1 uqor self-send whose memo
 * is the commitment. The same shape as the official QoreSign example.
 */
export function anchorCommitment(
  rest: string,
  account: DedicatedAccount,
  memo: string,
  onSigned?: (txBytes: Uint8Array) => void | Promise<void>,
): Promise<BroadcastOutcome> {
  const msg: EncodedAny = {
    typeUrl: "/cosmos.bank.v1beta1.MsgSend",
    value: MsgSend.encode({
      fromAddress: account.address,
      toAddress: account.address,
      amount: [{ denom: FEE_DENOM, amount: "1" }],
    }).finish(),
  };
  return signAndSend(rest, account, [msg], memo, "hybrid", onSigned);
}

/** Hybrid-signed bank send, used to move test QOR between a participant's own accounts. */
export function sendTokens(rest: string, account: DedicatedAccount, to: string, uqor: bigint): Promise<BroadcastOutcome> {
  if (uqor <= 0n || uqor > 50_000_000n) throw new Error("AMOUNT_OUT_OF_BOUNDS");
  const msg: EncodedAny = {
    typeUrl: "/cosmos.bank.v1beta1.MsgSend",
    value: MsgSend.encode({ fromAddress: account.address, toAddress: to, amount: [{ denom: FEE_DENOM, amount: uqor.toString() }] }).finish(),
  };
  return signAndSend(rest, account, [msg], "", "hybrid");
}
