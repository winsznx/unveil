import { CHAIN_ID, nowIso, randomBytes, randomUuid, toB64u, type Statement, type StatementOf } from "@unveil/shared";

const STATEMENT_TTL_MS = 15 * 60 * 1000;

export function buildStatement<A extends Statement["action"]>(
  action: A,
  origin: string,
  actorAddress: string,
  accountLinkId: string | null,
  body: StatementOf<A>["body"],
): StatementOf<A> {
  const issued = new Date();
  return {
    schema: "unveil-statement/1",
    action,
    chainId: CHAIN_ID,
    origin,
    id: randomUuid(),
    actorAddress,
    accountLinkId,
    issuedAt: nowIso(),
    expiresAt: new Date(issued.getTime() + STATEMENT_TTL_MS).toISOString(),
    nonce: toB64u(randomBytes(32)),
    body,
  } as StatementOf<A>;
}
