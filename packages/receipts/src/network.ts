import { fetchPqKeyStatus } from "@qorechain/qoresign/network";
import { checkAnchor, type ChainEndpoints } from "@unveil/qorechain";
import { DEFAULT_REST, DEFAULT_SECONDARY_REST } from "@unveil/shared";
import type { ChainReader } from "./verify.ts";

/** Public Diana REST gateways the verifier may read from. Anything else could feed it a forged chain view. */
export const ALLOWED_REST = [DEFAULT_REST, DEFAULT_SECONDARY_REST] as const;

export const isAllowedRest = (url: string): boolean => ALLOWED_REST.some((allowed) => allowed === url);

async function readPqKey(endpoints: ChainEndpoints, address: string): Promise<Uint8Array | undefined> {
  let lastError: unknown = new Error("no REST endpoint configured");
  for (const rest of [endpoints.rest, endpoints.secondaryRest]) {
    if (!rest) continue;
    try {
      const status = await fetchPqKeyStatus({ rest, address });
      return status.registered ? status.publicKey : undefined;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export function networkChainReader(endpoints: ChainEndpoints): ChainReader {
  const keys = new Map<string, Promise<Uint8Array | undefined>>();
  return {
    lookupAnchor: (expected) => checkAnchor(endpoints, expected),
    pqKeyOf: (address) => {
      let key = keys.get(address);
      if (!key) {
        key = readPqKey(endpoints, address);
        keys.set(address, key);
      }
      return key;
    },
  };
}
