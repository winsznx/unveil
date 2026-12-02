import { statements } from "@unveil/db";
import { verifySignaturesWithChain } from "@unveil/qorechain";
import {
  CHAIN_ID,
  anchorMemo,
  canonicalText,
  parseStrictJson,
  signedEventDigest,
  signedStatementSchema,
  statementDigest,
  statementSchema,
  utf8,
  type AnchoredAction,
  type SignedStatement,
  type Statement,
  type StatementAction,
  type StatementOf,
} from "@unveil/shared";
import type { AppContext } from "./context.ts";
import { ApiError } from "./errors.ts";

const CLOCK_SKEW_MS = 5 * 60 * 1000;

export interface AcceptedStatement<A extends StatementAction> {
  statement: StatementOf<A>;
  signed: SignedStatement;
  payloadDigest: string;
  signedEventDigest: string;
}

/**
 * Validate a signed statement for a live action: exact canonical bytes,
 * expected action and signers, our origin and chain, a live validity window,
 * and both signature layers against each signer's registered keys.
 */
export async function acceptStatement<A extends StatementAction>(
  ctx: AppContext,
  raw: unknown,
  action: A,
  requiredSigners: string[],
): Promise<AcceptedStatement<A>> {
  const parsedSigned = signedStatementSchema.safeParse(raw);
  if (!parsedSigned.success) throw new ApiError("VALIDATION", "Signed statement is malformed.");
  const signed = parsedSigned.data;
  let statement: StatementOf<A>;
  try {
    const value = statementSchema.parse(parseStrictJson(signed.payload, 4096));
    if (value.action !== action) throw new Error("action");
    statement = value as StatementOf<A>;
  } catch {
    throw new ApiError("VALIDATION", `Expected a valid ${action} statement.`);
  }
  if (canonicalText(statement) !== signed.payload) throw new ApiError("VALIDATION", "Statement is not in canonical form.");
  if (statement.chainId !== CHAIN_ID) throw new ApiError("VALIDATION", "Statement is for another network.");
  if (statement.origin !== ctx.config.APP_ORIGIN) throw new ApiError("VALIDATION", "Statement was made for another origin.");
  const now = Date.now();
  if (Date.parse(statement.issuedAt) - now > CLOCK_SKEW_MS) throw new ApiError("VALIDATION", "Statement is dated in the future.");
  if (Date.parse(statement.expiresAt) <= now) throw new ApiError("STALE", "Statement has expired. Sign it again.");
  const signerSet = new Set(signed.signatures.map((s) => s.address));
  if (signerSet.size !== signed.signatures.length || signerSet.size !== requiredSigners.length || !requiredSigners.every((a) => signerSet.has(a))) {
    throw new ApiError("SIGNATURE_INVALID", "Statement is not signed by the expected accounts.");
  }
  try {
    await verifySignaturesWithChain(ctx.chain.rest, signed);
  } catch (err) {
    const message = (err as Error).message;
    if (/fetch|network|unavailable|timeout/i.test(message)) throw new ApiError("CHAIN_UNAVAILABLE", "Could not read signer keys on Diana.", true);
    throw new ApiError("SIGNATURE_INVALID", "Signature did not verify against the registered ML-DSA-87 and classical keys.");
  }
  const bytes = utf8(signed.payload);
  return { statement, signed, payloadDigest: statementDigest(bytes), signedEventDigest: signedEventDigest(signed, bytes) };
}

export async function storeStatement<A extends StatementAction>(
  ctx: AppContext,
  tx: Pick<AppContext["db"], "insert">,
  accepted: AcceptedStatement<A>,
): Promise<string> {
  const st = accepted.statement as Statement;
  try {
    const [row] = await tx
      .insert(statements)
      .values({
        action: st.action,
        chainId: st.chainId,
        actorAddress: st.actorAddress,
        payload: accepted.signed.payload,
        payloadDigest: accepted.payloadDigest,
        signatures: accepted.signed.signatures,
        signedEventDigest: accepted.signedEventDigest,
        nonce: st.nonce,
        issuedAt: new Date(st.issuedAt),
      })
      .returning({ id: statements.id });
    return (row as { id: string }).id;
  } catch (err) {
    if (/duplicate key|unique/i.test((err as Error).message)) throw new ApiError("CONFLICT", "This statement was already used.");
    throw err;
  }
}

export const expectedMemo = <A extends StatementAction>(action: AnchoredAction, accepted: AcceptedStatement<A>) =>
  anchorMemo(action, accepted.signedEventDigest);
