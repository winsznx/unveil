import { fetchKemKey, type KemKeyStatus } from "@qorechain/qoreseal/network";
import { fetchPqKeyStatus, inspectTransaction, type InspectedTransaction, type PqKeyStatus } from "@qorechain/qoresign/network";
import { CHAIN_ID, FEE_DENOM } from "@unveil/shared";

export interface ChainEndpoints {
  rest: string;
  secondaryRest?: string;
  rpc?: string;
}

export class ChainUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChainUnavailableError";
  }
}

async function getJson<T>(url: string, timeoutMs = 10_000): Promise<{ status: number; body: T | undefined }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const body = res.ok ? ((await res.json()) as T) : undefined;
    return { status: res.status, body };
  } catch (err) {
    throw new ChainUnavailableError(`could not reach ${new URL(url).host}: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

export interface LatestBlock {
  chainId: string;
  height: bigint;
  time: string;
}

export async function latestBlock(rest: string): Promise<LatestBlock> {
  const { body } = await getJson<{ block: { header: { chain_id: string; height: string; time: string } } }>(
    `${rest}/cosmos/base/tendermint/v1beta1/blocks/latest`,
  );
  if (!body) throw new ChainUnavailableError("latest block unavailable");
  return { chainId: body.block.header.chain_id, height: BigInt(body.block.header.height), time: body.block.header.time };
}

export async function assertDiana(rest: string): Promise<LatestBlock> {
  const block = await latestBlock(rest);
  if (block.chainId !== CHAIN_ID) throw new Error(`WRONG_CHAIN: node reports ${block.chainId}`);
  return block;
}

export interface AccountState {
  exists: boolean;
  accountNumber: bigint;
  sequence: bigint;
}

export async function accountState(rest: string, address: string): Promise<AccountState> {
  const { status, body } = await getJson<{ info?: { account_number: string; sequence?: string } }>(
    `${rest}/cosmos/auth/v1beta1/account_info/${address}`,
  );
  if (!body?.info) {
    if (status === 404 || status === 400 || status === 500) return { exists: false, accountNumber: 0n, sequence: 0n };
    throw new ChainUnavailableError(`account lookup returned ${status}`);
  }
  return { exists: true, accountNumber: BigInt(body.info.account_number), sequence: BigInt(body.info.sequence ?? "0") };
}

export async function balance(rest: string, address: string): Promise<bigint> {
  const { body } = await getJson<{ balance?: { amount: string } }>(
    `${rest}/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=${FEE_DENOM}`,
  );
  return BigInt(body?.balance?.amount ?? "0");
}

export function pqStatus(rest: string, address: string): Promise<PqKeyStatus> {
  return fetchPqKeyStatus({ rest, address });
}

export function kemStatus(rest: string, address: string): Promise<KemKeyStatus> {
  return fetchKemKey({ rest, address });
}

export interface TxLookup {
  found: boolean;
  tx?: InspectedTransaction;
  blockTime?: string;
}

export async function lookupTx(endpoints: ChainEndpoints, txhash: string): Promise<TxLookup> {
  const tx = await inspectTransaction({ rest: endpoints.rest, txhash, chainId: CHAIN_ID });
  if (!tx) return { found: false };
  const { body } = await getJson<{ tx_response?: { timestamp: string } }>(`${endpoints.rest}/cosmos/tx/v1beta1/txs/${txhash}`);
  return { found: true, tx, blockTime: body?.tx_response?.timestamp ?? "" };
}

export interface AnchorExpectation {
  txHash: string;
  signer: string;
  memo: string;
}

export type AnchorCheck =
  | { status: "confirmed"; height: bigint; blockTime: string; observedVia: string; corroborated: boolean }
  | { status: "pending" }
  | { status: "rejected"; reason: string }
  | { status: "indeterminate"; reason: string };

/**
 * A commitment counts only when the committed transaction succeeded, is a
 * 1 uqor self-send from the expected account carrying exactly the expected
 * memo, and carries an ML-DSA-87 layer that verifies against the signer's
 * registered key. A green explorer row is not enough.
 */
export async function checkAnchor(endpoints: ChainEndpoints, expected: AnchorExpectation): Promise<AnchorCheck> {
  let primary: TxLookup;
  try {
    primary = await lookupTx(endpoints, expected.txHash);
  } catch (err) {
    return { status: "indeterminate", reason: (err as Error).message };
  }
  if (!primary.found || !primary.tx) return { status: "pending" };
  const tx = primary.tx;
  if (tx.chainId !== CHAIN_ID) return { status: "rejected", reason: "WRONG_CHAIN" };
  if (tx.code !== 0) return { status: "rejected", reason: `TX_FAILED code ${tx.code} ${tx.codespace}` };
  if (tx.memo !== expected.memo) return { status: "rejected", reason: "MEMO_MISMATCH" };
  if (tx.signer?.address !== expected.signer) return { status: "rejected", reason: "SIGNER_MISMATCH" };
  if (tx.messages.length !== 1 || tx.messages[0]?.typeUrl !== "/cosmos.bank.v1beta1.MsgSend") {
    return { status: "rejected", reason: "UNEXPECTED_MESSAGES" };
  }
  if (!tx.pqLayer.present || tx.tier !== "pqc") return { status: "rejected", reason: "NOT_HYBRID_SIGNED" };
  if (tx.pqLayer.verified !== true) {
    return { status: "indeterminate", reason: `PQ_LAYER_NOT_VERIFIED_AGAINST_CURRENT_KEY ${tx.pqLayer.reason ?? ""}`.trim() };
  }
  let corroborated = false;
  if (endpoints.secondaryRest) {
    try {
      const second = await lookupTx({ rest: endpoints.secondaryRest }, expected.txHash);
      if (second.found && second.tx) {
        if (second.tx.height !== tx.height || second.tx.memo !== tx.memo || second.tx.code !== tx.code) {
          return { status: "indeterminate", reason: "NODES_DISAGREE" };
        }
        corroborated = true;
      }
    } catch {
      corroborated = false;
    }
  }
  return { status: "confirmed", height: tx.height, blockTime: primary.blockTime ?? "", observedVia: endpoints.rest, corroborated };
}
