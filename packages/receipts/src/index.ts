import { ALLOWED_REST, isAllowedRest, networkChainReader } from "./network.ts";
import type { VerificationResult } from "./result.ts";
import { verifyReceiptWith, type VerifyInput } from "./verify.ts";

export { ALLOWED_REST, isAllowedRest, networkChainReader };
export type { InstitutionIdentity, Overall, ProofField, VerificationMessage, VerificationResult } from "./result.ts";
export { verifyReceiptWith, type AnchorLookup, type ChainReader, type VerifyInput } from "./verify.ts";

/** Verify a receipt against the public Diana gateways. Runs unchanged in the browser and in Node. */
export function verifyReceipt(input: VerifyInput): Promise<VerificationResult> {
  for (const url of [input.rest, input.secondaryRest]) {
    if (url !== undefined && !isAllowedRest(url)) {
      return Promise.reject(new RangeError(`REST endpoint ${url} is not allowed. Use one of: ${ALLOWED_REST.join(", ")}.`));
    }
  }
  return verifyReceiptWith(networkChainReader({ rest: input.rest, secondaryRest: input.secondaryRest }), input);
}
