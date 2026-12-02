import { mldsa87 } from "@qorechain/pqc";
import { fromBase64, messagePqSignBytes, verifyMessage } from "@qorechain/qoresign";
import { envelopeHash, fileDigest, openPackage, type OpenedPackage } from "@unveil/crypto";
import type { AnchorCheck, AnchorExpectation } from "@unveil/qorechain";
import {
  CHAIN_ID,
  DOMAINS,
  Hjson,
  LIMITS,
  anchorMemo,
  canonicalText,
  parseStrictJson,
  receiptSchema,
  signedEventDigest,
  statementDigest,
  statementSchema,
  utf8,
  type AnchoredAction,
  type AnchoredStatement,
  type Policy,
  type Receipt,
  type Role,
  type Roster,
  type Statement,
  type StatementOf,
} from "@unveil/shared";
import { Findings, overallOf, type ProofField, type VerificationResult } from "./result.ts";

export type AnchorLookup = AnchorCheck;

/** Everything the verifier needs from the network. Injected so tests and the browser can supply their own. */
export interface ChainReader {
  lookupAnchor(expected: AnchorExpectation): Promise<AnchorLookup>;
  /** The ML-DSA-87 public key registered for `address` now, or undefined when none is registered. */
  pqKeyOf(address: string): Promise<Uint8Array | undefined>;
}

export interface VerifyInput {
  receiptText: string;
  packageBytes?: Uint8Array;
  fileBytes?: { fileId: string; bytes: Uint8Array };
  envelopeBytes?: Uint8Array;
  rest: string;
  secondaryRest?: string;
  now?: Date;
}

type Group = "authority" | "binding" | "submission" | "reviewer";

const GROUP_FIELDS: Record<Group, { statement: ProofField; chain: ProofField }> = {
  authority: { statement: "authorityAtEvent", chain: "authorityAtEvent" },
  binding: { statement: "accountBinding", chain: "accountBinding" },
  submission: { statement: "submissionSignature", chain: "submissionChain" },
  reviewer: { statement: "reviewerSignature", chain: "reviewerChain" },
};

const ACKNOWLEDGING_ROLES: ReadonlySet<Role> = new Set(["reviewer", "intake", "admin"]);

interface Item<A extends AnchoredAction> {
  label: string;
  action: A;
  group: Group;
  anchored: AnchoredStatement;
}

interface Checked<A extends AnchoredAction> extends Item<A> {
  statement: StatementOf<A>;
}

type AnyChecked = { [A in AnchoredAction]: Checked<A> }[AnchoredAction];

interface RosterView {
  sequence: number;
  roster: Roster;
  policy: Policy;
  digest: string;
  policyDigest: string;
  height: bigint;
  checked: Checked<"roster"> | undefined;
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const heightOf = (anchored: AnchoredStatement): bigint => BigInt(anchored.anchor.height);

function isAction<A extends AnchoredAction>(statement: Statement, action: A): statement is StatementOf<A> {
  return statement.action === action;
}

function requiredSigners(statement: Statement): string[] {
  return statement.action === "account-link"
    ? [statement.body.qorexAddress, statement.body.dedicatedAddress]
    : [statement.actorAddress];
}

function sameMembers(actual: string[], expected: string[]): boolean {
  const set = new Set(actual);
  return set.size === actual.length && actual.length === expected.length && expected.every((a) => set.has(a));
}

function hasRole(roster: Roster, address: string, roles: ReadonlySet<Role>): boolean {
  return roster.members.some((m) => m.address === address && m.roles.some((r) => roles.has(r)));
}

function issuesText(issues: readonly { path: readonly PropertyKey[]; message: string }[]): string {
  return issues
    .slice(0, 3)
    .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

/** Step b: the signed bytes parse to the expected statement and the anchor memo commits to exactly these signers. */
function inspectStatement<A extends AnchoredAction>(f: Findings, item: Item<A>): Checked<A> | undefined {
  const field = GROUP_FIELDS[item.group].statement;
  const { signed, anchor } = item.anchored;
  const fail = (why: string): undefined => {
    f.invalid(field, `${item.label}: ${why}`);
    return undefined;
  };

  let value: unknown;
  try {
    value = parseStrictJson(signed.payload, LIMITS.maxStatementBytes);
  } catch (err) {
    return fail(`signed statement is not valid JSON (${errText(err)}).`);
  }
  if (canonicalText(value) !== signed.payload) return fail("signed statement is not in canonical form.");
  const parsed = statementSchema.safeParse(value);
  if (!parsed.success) return fail(`signed statement does not match the statement schema (${issuesText(parsed.error.issues)}).`);
  const statement = parsed.data;
  if (statement.chainId !== CHAIN_ID) return fail(`statement is for chain ${statement.chainId}, not ${CHAIN_ID}.`);
  // An account link is made by the QoreX identity but anchored by the dedicated account it links, because only that account signs Unveil transactions.
  const expectedSender = statement.action === "account-link" ? statement.body.dedicatedAddress : statement.actorAddress;
  if (expectedSender !== anchor.signer) return fail("the anchor transaction was sent by a different account than the one that must anchor this statement.");

  const signers = signed.signatures.map((s) => s.address);
  if (!sameMembers(signers, requiredSigners(statement))) return fail("the statement is not signed by exactly the accounts it requires.");
  for (const { address, signature } of signed.signatures) {
    if (signature.signatureType !== "ml-dsa-87-hybrid" || !signature.pq) {
      return fail(`the signature by ${address} is classical only. A hybrid ML-DSA-87 signature is required.`);
    }
  }

  const digest = signedEventDigest(signed, utf8(signed.payload));
  if (anchor.memo !== anchorMemo(item.action, digest)) return fail("the anchor memo does not commit to this signed statement.");
  if (!isAction(statement, item.action)) return fail(`expected a ${item.action} statement but found ${statement.action}.`);
  return { ...item, statement };
}

/** Step c: both signature layers against the ML-DSA-87 key each signer has registered now. */
async function checkSignatures(f: Findings, deps: ChainReader, item: AnyChecked): Promise<void> {
  const field = GROUP_FIELDS[item.group].statement;
  const data = utf8(item.anchored.signed.payload);
  await Promise.all(
    item.anchored.signed.signatures.map(async ({ address, signature }) => {
      let pqPublicKey: Uint8Array | undefined;
      try {
        pqPublicKey = await deps.pqKeyOf(address);
      } catch (err) {
        f.unresolved(field, `${item.label}: the ML-DSA-87 key of ${address} could not be read (${errText(err)}).`);
        return;
      }
      if (!pqPublicKey) {
        f.unresolved(field, `${item.label}: ${address} has no ML-DSA-87 key registered now, so its signature cannot be checked.`);
        return;
      }
      try {
        verifyMessage({ chainId: CHAIN_ID, signer: address, data, signature, pqPublicKey, requirePq: true });
      } catch (err) {
        f.invalid(field, `${item.label}: the signature by ${address} does not verify (${errText(err)}).`);
        return;
      }
      // A second, independent check of the ML-DSA-87 layer with the qorechain-pqc
      // kit, over the exact domain-separated bytes QoreSign defines.
      const pq = signature.pq ? fromBase64(signature.pq.signature) : undefined;
      if (!pq || !mldsa87.verify(pqPublicKey, messagePqSignBytes(CHAIN_ID, data), pq)) {
        f.invalid(field, `${item.label}: the ML-DSA-87 signature by ${address} fails the independent qorechain-pqc check.`);
      }
    }),
  );
}

/** Step d: the anchor transaction exists, succeeded, carries the memo and sits at the claimed height. */
async function checkAnchorOnChain(f: Findings, deps: ChainReader, item: AnyChecked): Promise<void> {
  const field = GROUP_FIELDS[item.group].chain;
  const { txHash, signer, memo, height } = item.anchored.anchor;
  let result: AnchorLookup;
  try {
    result = await deps.lookupAnchor({ txHash, signer, memo });
  } catch (err) {
    f.unresolved(field, `${item.label}: transaction ${txHash} could not be read (${errText(err)}).`);
    return;
  }
  switch (result.status) {
    case "confirmed":
      if (result.height !== BigInt(height)) {
        f.invalid(field, `${item.label}: transaction ${txHash} is at height ${result.height}, not ${height} as the receipt states.`);
      }
      return;
    case "rejected":
      f.invalid(field, `${item.label}: transaction ${txHash} does not prove this statement (${result.reason}).`);
      return;
    case "pending":
      f.unresolved(field, `${item.label}: transaction ${txHash} was not found on the network.`);
      return;
    case "indeterminate":
      f.unresolved(field, `${item.label}: transaction ${txHash} could not be confirmed (${result.reason}).`);
      return;
  }
}

function rosterViews(receipt: Receipt, checked: (Checked<"roster"> | undefined)[]): RosterView[] {
  return receipt.rosters
    .map((entry, i) => ({
      sequence: entry.roster.sequence,
      roster: entry.roster,
      policy: entry.policy,
      digest: Hjson(DOMAINS.roster, entry.roster),
      policyDigest: Hjson(DOMAINS.policy, entry.policy),
      height: heightOf(entry.statement),
      checked: checked[i],
    }))
    .sort((a, b) => a.sequence - b.sequence);
}

/** Step f: office root, roster progression and the roles behind each event. */
function checkAuthority(
  f: Findings,
  receipt: Receipt,
  root: Checked<"office-root"> | undefined,
  rosters: RosterView[],
  submission: Checked<"submission"> | undefined,
  ack: Checked<"acknowledgement"> | undefined,
  links: Map<string, Checked<"account-link">>,
): void {
  const A = "authorityAtEvent";
  if (root) {
    if (root.statement.body.officeId !== receipt.officeId) f.invalid(A, "The office root belongs to a different office.");
    if (root.statement.body.trustKind !== receipt.trustKind) f.invalid(A, "The receipt's trust label differs from the signed office root.");
  }
  const rootHeight = heightOf(receipt.officeRoot);

  rosters.forEach((view, i) => {
    const label = `Roster ${view.sequence}`;
    const previous = rosters[i - 1];
    if (view.sequence !== i + 1) f.invalid(A, `The roster history is incomplete. Expected roster ${i + 1} but found roster ${view.sequence}.`);
    if (view.roster.officeId !== receipt.officeId || view.policy.officeId !== receipt.officeId) f.invalid(A, `${label} belongs to a different office.`);
    if (view.policyDigest !== view.roster.policyDigest) f.invalid(A, `${label} does not commit to the policy included with it.`);
    if (view.roster.previousRosterDigest !== (previous ? previous.digest : null)) f.invalid(A, `${label} does not follow the roster before it.`);
    if (view.height < rootHeight) f.invalid(A, `${label} was anchored before the office root.`);
    if (previous && view.height < previous.height) f.invalid(A, `${label} was anchored before roster ${previous.sequence}.`);

    const statement = view.checked?.statement;
    if (!statement) return;
    const body = statement.body;
    if (
      body.officeId !== receipt.officeId ||
      body.sequence !== view.sequence ||
      body.previousRosterDigest !== view.roster.previousRosterDigest ||
      body.rosterDigest !== view.digest ||
      body.policyDigest !== view.policyDigest
    ) {
      f.invalid(A, `${label}: the signed roster statement does not match the roster snapshot.`);
    }
    if (!previous) {
      if (root && statement.actorAddress !== root.statement.body.rootAddress) f.invalid(A, `${label} was not signed by the office root account.`);
    } else if (!hasRole(previous.roster, statement.actorAddress, new Set(["admin"]))) {
      f.invalid(A, `${label} was not signed by an admin of roster ${previous.sequence}.`);
    }
  });

  const byDigest = new Map(rosters.map((r) => [r.digest, r]));

  if (submission) {
    const roster = byDigest.get(submission.statement.body.rosterDigest);
    if (!roster) {
      f.invalid(A, "The submission refers to a roster that is not in the receipt.");
    } else {
      if (submission.statement.body.policyDigest !== roster.roster.policyDigest) {
        f.invalid(A, `The submission names a policy other than the one in roster ${roster.sequence}.`);
      }
      if (roster.height > heightOf(submission.anchored)) f.invalid(A, `Roster ${roster.sequence} was anchored after the submission that relies on it.`);
    }
  }

  if (ack) {
    const actor = ack.statement.actorAddress;
    const ackHeight = heightOf(ack.anchored);
    const roster = byDigest.get(ack.statement.body.reviewerRosterDigest);
    if (!roster) {
      f.invalid(A, "The acknowledgement refers to a roster that is not in the receipt.");
      return;
    }
    if (roster.height > ackHeight) f.invalid(A, `Roster ${roster.sequence} was anchored after the acknowledgement that relies on it.`);
    const member = roster.roster.members.find((m) => m.address === actor);
    if (!member || !member.roles.some((r) => ACKNOWLEDGING_ROLES.has(r))) {
      f.invalid(A, `The acknowledging account ${actor} is not a reviewer, intake officer or admin in roster ${roster.sequence}.`);
      return;
    }
    const link = links.get(actor);
    if (member.linkId !== ack.statement.accountLinkId || (link && link.statement.body.qorexAddress !== member.qorexAddress)) {
      f.invalid(A, `The acknowledging account's entry in roster ${roster.sequence} belongs to a different account link.`);
    }
    // A later roster anchored before the acknowledgement may have removed the reviewer.
    for (const later of rosters) {
      if (later.sequence > roster.sequence && later.height <= ackHeight && !hasRole(later.roster, actor, ACKNOWLEDGING_ROLES)) {
        f.invalid(A, `The acknowledging account had lost its review role in roster ${later.sequence} before it acknowledged.`);
      }
    }
  }
}

/** Step e: each event signer is a dedicated account bound to a QoreX account by a dual-signed link. */
function checkBinding(
  f: Findings,
  links: Map<string, Checked<"account-link">>,
  events: [string, Checked<"submission"> | Checked<"acknowledgement"> | undefined][],
): void {
  const B = "accountBinding";
  for (const [label, event] of events) {
    if (!event) continue;
    const actor = event.statement.actorAddress;
    const link = links.get(actor);
    if (!link) {
      f.invalid(B, `The ${label} was signed by ${actor}, which no account link in the receipt binds to a QoreX account.`);
      continue;
    }
    if (event.statement.accountLinkId !== link.statement.body.linkId) {
      f.invalid(B, `The ${label} names a different account link than the one that binds its signer.`);
    }
    if (heightOf(link.anchored) > heightOf(event.anchored)) {
      f.invalid(B, `The account link for the ${label} signer was anchored after the ${label}.`);
    }
  }
}

function differences(pairs: [string, unknown, unknown][]): string[] {
  return pairs.filter(([, a, b]) => a !== b).map(([name]) => name);
}

/** Step g: the signed statements commit to exactly the version this receipt describes. */
function checkVersionBinding(
  f: Findings,
  receipt: Receipt,
  submission: Checked<"submission"> | undefined,
  ack: Checked<"acknowledgement"> | undefined,
  grant: Checked<"grant"> | undefined,
): void {
  if (submission) {
    const b = submission.statement.body;
    const diff = differences([
      ["office", b.officeId, receipt.officeId],
      ["disclosure", b.disclosureId, receipt.disclosureId],
      ["version number", b.version, receipt.version],
      ["parent version", b.parentVersionDigest, receipt.parentVersionDigest],
      ["version digest", b.versionDigest, receipt.versionDigest],
      ["original envelope", b.envelopeHash, receipt.originalEnvelopeHash],
    ]);
    if (diff.length) f.invalid("submissionSignature", `Receipt does not match this version. The signed submission differs in: ${diff.join(", ")}.`);
  }

  if (!receipt.acknowledgement) {
    if (receipt.grant) f.invalid("schemaValid", "The receipt includes a grant but no acknowledgement that uses it.");
    return;
  }
  if (!ack) return;

  const R = "reviewerSignature";
  const b = ack.statement.body;
  const diff = differences([
    ["office", b.officeId, receipt.officeId],
    ["disclosure", b.disclosureId, receipt.disclosureId],
    ["version number", b.version, receipt.version],
    ["version digest", b.versionDigest, receipt.versionDigest],
    ["original envelope", b.originalEnvelopeHash, receipt.originalEnvelopeHash],
    ["submission statement", b.submissionStatementDigest, statementDigest(utf8(receipt.submission.signed.payload))],
    ["submission transaction", b.submissionTxHash, receipt.submission.anchor.txHash],
  ]);
  if (diff.length) f.invalid(R, `Receipt does not match this version. The signed acknowledgement differs in: ${diff.join(", ")}.`);

  if (b.reviewerGrantId === null) {
    if (receipt.grant) f.invalid("schemaValid", "The receipt includes a grant that the acknowledgement does not use.");
    if (b.openedEnvelopeHash !== receipt.originalEnvelopeHash) {
      f.invalid(R, "The acknowledgement names an opened envelope other than the original submission, without a grant.");
    }
    return;
  }
  if (!receipt.grant) {
    f.invalid(R, "The acknowledgement says the reviewer opened a re-sealed copy, but the receipt has no grant.");
    return;
  }
  if (!grant) return;
  const g = grant.statement.body;
  if (g.grantId !== b.reviewerGrantId) f.invalid(R, "The grant in the receipt is not the one the acknowledgement names.");
  if (g.newEnvelopeHash !== b.openedEnvelopeHash) f.invalid(R, "The reviewer opened an envelope that the grant did not create.");
  const grantDiff = differences([
    ["office", g.officeId, receipt.officeId],
    ["disclosure", g.disclosureId, receipt.disclosureId],
    ["version number", g.version, receipt.version],
    ["version digest", g.versionDigest, receipt.versionDigest],
  ]);
  if (grantDiff.length) f.invalid(R, `Receipt does not match this version. The signed grant differs in: ${grantDiff.join(", ")}.`);
  if (g.recipientAddress !== ack.statement.actorAddress || g.recipientLinkId !== ack.statement.accountLinkId) {
    f.invalid(R, "The grant was made to a different account than the acknowledging reviewer.");
  }
}

/** Chronology between the events themselves. Roster and link timing is checked with authority and binding. */
function checkChronology(f: Findings, receipt: Receipt): void {
  const submitted = heightOf(receipt.submission);
  if (heightOf(receipt.officeRoot) > submitted) f.invalid("authorityAtEvent", "The office root was anchored after the submission.");
  if (!receipt.acknowledgement) return;
  const acknowledged = heightOf(receipt.acknowledgement);
  if (submitted >= acknowledged) f.invalid("reviewerChain", "The acknowledgement was not anchored after the submission it acknowledges.");
  if (receipt.grant) {
    const granted = heightOf(receipt.grant);
    if (granted >= acknowledged) f.invalid("reviewerChain", "The grant was not anchored before the acknowledgement that relies on it.");
    if (granted <= submitted) f.invalid("reviewerChain", "The grant was not anchored after the submission it re-seals.");
  }
}

/** Step h: optional local content. Nothing selected leaves content match not checked. */
function checkContent(f: Findings, receipt: Receipt, input: VerifyInput, grant: Checked<"grant"> | undefined): void {
  const C = "contentMatch";
  const subject = receipt.acknowledgement ? "acknowledged" : "submitted";
  if (!input.packageBytes && !input.fileBytes && !input.envelopeBytes) {
    f.note("warn", "No document selected. Content match has not been checked.");
    return;
  }

  let pkg: OpenedPackage | undefined;
  if (input.packageBytes) {
    try {
      pkg = openPackage(input.packageBytes);
    } catch (err) {
      f.invalid(C, `The selected package could not be read as an Unveil package (${errText(err)}).`);
    }
    if (pkg && pkg.versionDigest !== receipt.versionDigest) {
      f.invalid(C, "Receipt does not match this version. The selected package has a different version digest.");
      pkg = undefined;
    } else if (pkg) {
      f.pass(C, `Package matches the ${subject} disclosure.`);
    }
  }

  if (input.fileBytes) {
    if (!input.packageBytes) {
      f.unresolved(C, "A single file can only be checked together with the package that lists it.");
    } else if (pkg) {
      const entry = pkg.manifest.files.find((x) => x.id === input.fileBytes?.fileId);
      if (!entry) f.invalid(C, "The selected file is not listed in this version.");
      else if (fileDigest(input.fileBytes.bytes) !== entry.sha3) f.invalid(C, `File does not match the ${subject} disclosure.`);
      else f.pass(C, `File matches the ${subject} disclosure.`);
    }
  }

  if (input.envelopeBytes) {
    const hash = envelopeHash(input.envelopeBytes);
    if (hash === receipt.originalEnvelopeHash) f.pass(C, "Envelope matches the original submission.");
    else if (grant && hash === grant.statement.body.newEnvelopeHash) f.pass(C, "Envelope matches the re-sealed copy created by the grant.");
    else f.invalid(C, "Envelope does not match this receipt.");
  }
}

function rejectedReceipt(checkedAt: string, sources: string[], reason: string): VerificationResult {
  return {
    schemaValid: "invalid",
    submissionSignature: "not_checked",
    submissionChain: "not_checked",
    reviewerSignature: "not_checked",
    reviewerChain: "not_checked",
    accountBinding: "not_checked",
    authorityAtEvent: "not_checked",
    contentMatch: "not_checked",
    institutionIdentity: "self_attested",
    latestStatus: "not_checked",
    overall: "invalid",
    checkedAt,
    sources,
    messages: [{ level: "error", text: reason }],
  };
}

export async function verifyReceiptWith(deps: ChainReader, input: VerifyInput): Promise<VerificationResult> {
  const checkedAt = (input.now ?? new Date()).toISOString();
  const sources = [input.rest, input.secondaryRest].filter((s): s is string => Boolean(s));

  let raw: unknown;
  try {
    raw = parseStrictJson(input.receiptText, LIMITS.maxReceiptBytes);
  } catch (err) {
    return rejectedReceipt(checkedAt, sources, `The receipt is not valid JSON (${errText(err)}).`);
  }
  const parsed = receiptSchema.safeParse(raw);
  if (!parsed.success) {
    return rejectedReceipt(checkedAt, sources, `The receipt does not match the unveil-receipt/1 format (${issuesText(parsed.error.issues)}).`);
  }
  const receipt = parsed.data;
  const hasAck = receipt.acknowledgement !== null;

  const f = new Findings({
    schemaValid: "valid",
    submissionSignature: "valid",
    submissionChain: "valid",
    reviewerSignature: hasAck ? "valid" : "not_applicable",
    reviewerChain: hasAck ? "valid" : "not_applicable",
    accountBinding: "valid",
    authorityAtEvent: "valid",
    contentMatch: "not_checked",
  });

  const root = inspectStatement(f, { label: "Office root", action: "office-root", group: "authority", anchored: receipt.officeRoot });
  const rosterChecks = receipt.rosters.map((entry) =>
    inspectStatement(f, { label: `Roster ${entry.roster.sequence}`, action: "roster", group: "authority", anchored: entry.statement }),
  );
  const linkChecks = receipt.accountLinks.map((anchored, i) =>
    inspectStatement(f, { label: `Account link ${i + 1}`, action: "account-link", group: "binding", anchored }),
  );
  const submission = inspectStatement(f, { label: "Submission", action: "submission", group: "submission", anchored: receipt.submission });
  const ack = receipt.acknowledgement
    ? inspectStatement(f, { label: "Acknowledgement", action: "acknowledgement", group: "reviewer", anchored: receipt.acknowledgement })
    : undefined;
  const grant =
    receipt.acknowledgement && receipt.grant
      ? inspectStatement(f, { label: "Grant", action: "grant", group: "reviewer", anchored: receipt.grant })
      : undefined;

  const links = new Map<string, Checked<"account-link">>();
  for (const link of linkChecks) {
    if (link && !links.has(link.statement.body.dedicatedAddress)) links.set(link.statement.body.dedicatedAddress, link);
  }
  const rosters = rosterViews(receipt, rosterChecks);

  checkVersionBinding(f, receipt, submission, ack, grant);
  checkBinding(f, links, [
    ["submission", submission],
    ["acknowledgement", ack],
  ]);
  checkAuthority(f, receipt, root, rosters, submission, ack, links);
  checkChronology(f, receipt);

  const checked = [root, ...rosterChecks, ...linkChecks, submission, ack, grant].filter((c): c is AnyChecked => c !== undefined);
  await Promise.all(checked.flatMap((item) => [checkSignatures(f, deps, item), checkAnchorOnChain(f, deps, item)]));

  checkContent(f, receipt, input, grant);

  const institutionIdentity = root?.statement.body.trustKind ?? receipt.trustKind;
  f.note(
    "warn",
    institutionIdentity === "demo"
      ? "This is a demo office. It does not represent a real institution."
      : "The office's institutional identity is self-attested and has not been independently verified.",
  );
  if (root) f.note("ok", `Office root account ${root.statement.body.rootAddress}. Compare it with the address the office publishes.`);
  f.note(
    "warn",
    "Signatures are checked against the ML-DSA-87 keys registered on chain now. Unveil accounts never rotate this key, so the current key stands for the key at signing time.",
  );
  f.note("warn", "A single receipt cannot show whether this is the latest version. Latest status has not been checked.");

  const s = f.status;
  const proofsValid = [s.submissionSignature, s.submissionChain, ...(hasAck ? [s.reviewerSignature, s.reviewerChain] : [])].every(
    (x) => x === "valid",
  );
  if (proofsValid) f.note("ok", "Signature and chain evidence verified.");
  if (!hasAck) f.note(proofsValid ? "ok" : "warn", proofsValid ? "Submission verified; no acknowledgement supplied." : "No acknowledgement supplied.");

  return {
    ...s,
    institutionIdentity,
    latestStatus: "not_checked",
    overall: overallOf(s, hasAck),
    checkedAt,
    sources,
    messages: f.messages,
  };
}
