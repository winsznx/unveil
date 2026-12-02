import { signMessage } from "@qorechain/qoresign";
import { buildPackage, envelopeHash, inspectFiles, type BuiltPackage } from "@unveil/crypto";
import { accountFromMnemonic, addSignature, newMnemonic, signStatementWith, type DedicatedAccount } from "@unveil/qorechain";
import {
  CHAIN_ID,
  DEFAULT_REST,
  DOMAINS,
  Hjson,
  anchorMemo,
  randomBytes,
  randomUuid,
  receiptSchema,
  signedEventDigest,
  statementDigest,
  toB64u,
  toHex,
  utf8,
  type AnchorEvidence,
  type AnchoredAction,
  type AnchoredStatement,
  type DisclosureForm,
  type Policy,
  type Receipt,
  type Role,
  type Roster,
  type SignedStatement,
  type StatementOf,
} from "@unveil/shared";
import type { ChainReader } from "./verify.ts";

const ORIGIN = "https://unveil.test";
const ISSUED_AT = "2026-12-01T10:00:00.000Z";
const EXPIRES_AT = "2026-12-01T10:10:00.000Z";

export interface Actors {
  rootDedicated: DedicatedAccount;
  rootQorex: DedicatedAccount;
  researcherDedicated: DedicatedAccount;
  researcherQorex: DedicatedAccount;
  reviewerDedicated: DedicatedAccount;
  reviewerQorex: DedicatedAccount;
}

let cachedActors: Actors | undefined;

/** ML-DSA-87 key derivation is slow enough that tests share one set of accounts. */
export function actors(): Actors {
  cachedActors ??= {
    rootDedicated: accountFromMnemonic(newMnemonic()),
    rootQorex: accountFromMnemonic(newMnemonic()),
    researcherDedicated: accountFromMnemonic(newMnemonic()),
    researcherQorex: accountFromMnemonic(newMnemonic()),
    reviewerDedicated: accountFromMnemonic(newMnemonic()),
    reviewerQorex: accountFromMnemonic(newMnemonic()),
  };
  return cachedActors;
}

export interface FixtureOptions {
  withAcknowledgement?: boolean;
  withGrant?: boolean;
  ackVersionDigest?: string;
  reviewerRoles?: Role[];
}

interface OnChainTx {
  height: bigint;
  signer: string;
  memo: string;
}

export interface Fixture {
  receipt: Receipt;
  reader: ChainReader;
  pkg: BuiltPackage;
  envelope: Uint8Array;
  grantEnvelope: Uint8Array | undefined;
  actors: Actors;
}

const header = (actor: DedicatedAccount, accountLinkId: string | null) => ({
  schema: "unveil-statement/1" as const,
  chainId: CHAIN_ID,
  origin: ORIGIN,
  id: randomUuid(),
  actorAddress: actor.address,
  accountLinkId,
  issuedAt: ISSUED_AT,
  expiresAt: EXPIRES_AT,
  nonce: toB64u(randomBytes(32)),
});

const form = (): DisclosureForm => ({
  title: "Low-power ultrasonic flow sensor",
  summary: "A clamp-on flow sensor that measures pipe flow with a duty-cycled transducer.",
  details: "The transducer is pulsed at 2 Hz and the time-of-flight difference is integrated over 30 cycles.",
  stage: "prototype",
  applications: "",
  priorArt: "",
  references: [],
  contributors: [{ id: randomUuid(), name: "A. Researcher", affiliation: "Test Lab", contribution: "", email: "", accountAddress: "" }],
  fundingStatus: "none",
  funding: [],
  publicDisclosureStatus: "none",
  publicDisclosures: [],
  relatedMaterial: "",
  otherFields: {},
  consent: { recipientsReviewed: true, policyRead: true, authorityToShare: true },
});

export const FIXTURE_PDF = utf8("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

export function buildFixture(options: FixtureOptions = {}): Fixture {
  const { withAcknowledgement = true, withGrant = false, reviewerRoles = ["reviewer"] } = options;
  const a = actors();
  const chain = new Map<string, OnChainTx>();
  const officeId = randomUuid();
  const disclosureId = randomUuid();

  const anchor = (signed: SignedStatement, action: AnchoredAction, signer: DedicatedAccount, height: number): AnchoredStatement => {
    const evidence: AnchorEvidence = {
      txHash: toHex(randomBytes(32)).toUpperCase(),
      height: String(height),
      blockTime: ISSUED_AT,
      signer: signer.address,
      memo: anchorMemo(action, signedEventDigest(signed, utf8(signed.payload))),
      observedVia: DEFAULT_REST,
    };
    chain.set(evidence.txHash, { height: BigInt(height), signer: evidence.signer, memo: evidence.memo });
    return { signed, anchor: evidence };
  };

  const link = (dedicated: DedicatedAccount, qorex: DedicatedAccount, height: number) => {
    const linkId = randomUuid();
    const statement: StatementOf<"account-link"> = {
      ...header(dedicated, linkId),
      action: "account-link",
      body: { linkId, qorexAddress: qorex.address, dedicatedAddress: dedicated.address, challengeId: randomUuid() },
    };
    const signed = signStatementWith(dedicated, statement);
    const qorexSignature = signMessage({
      chainId: CHAIN_ID,
      signer: qorex.address,
      data: utf8(signed.payload),
      classicalKey: qorex.classical,
      pqKey: qorex.pq,
    });
    return { linkId, anchored: anchor(addSignature(signed, qorex.address, qorexSignature), "account-link", dedicated, height) };
  };

  const rootLink = link(a.rootDedicated, a.rootQorex, 100);
  const researcherLink = link(a.researcherDedicated, a.researcherQorex, 103);
  const reviewerLink = link(a.reviewerDedicated, a.reviewerQorex, 104);

  const policy: Policy = {
    schema: "unveil-policy/1",
    officeId,
    sequence: 1,
    previousPolicyDigest: null,
    instructions: "",
    questions: [],
    intakeRoles: ["admin", "intake"],
    recoveryLinkIds: [],
    retentionDays: 365,
    acceptingDisclosures: true,
    exportDisclaimer: "",
  };
  const policyDigest = Hjson(DOMAINS.policy, policy);

  const root: StatementOf<"office-root"> = {
    ...header(a.rootDedicated, rootLink.linkId),
    action: "office-root",
    body: {
      officeId,
      publicNameDigest: Hjson(DOMAINS.officeName, "Test Technology Transfer Office"),
      rootAddress: a.rootDedicated.address,
      rootLinkId: rootLink.linkId,
      policyDigest,
      trustKind: "demo",
    },
  };
  const officeRoot = anchor(signStatementWith(a.rootDedicated, root), "office-root", a.rootDedicated, 101);

  const member = (account: DedicatedAccount, qorex: DedicatedAccount, linkId: string, roles: Role[]) => ({
    linkId,
    address: account.address,
    qorexAddress: qorex.address,
    roles,
    cardDigest: toHex(randomBytes(32)),
    displayName: "",
  });
  const rootMember = member(a.rootDedicated, a.rootQorex, rootLink.linkId, ["admin"]);
  const reviewerMember = member(a.reviewerDedicated, a.reviewerQorex, reviewerLink.linkId, reviewerRoles);

  const rosterEntry = (roster: Roster, height: number) => {
    const rosterDigest = Hjson(DOMAINS.roster, roster);
    const statement: StatementOf<"roster"> = {
      ...header(a.rootDedicated, rootLink.linkId),
      action: "roster",
      body: {
        officeId,
        sequence: roster.sequence,
        previousRosterDigest: roster.previousRosterDigest,
        rosterDigest,
        policyDigest,
      },
    };
    return { rosterDigest, entry: { roster, policy, statement: anchor(signStatementWith(a.rootDedicated, statement), "roster", a.rootDedicated, height) } };
  };
  const roster1 = rosterEntry(
    { schema: "unveil-roster/1", chainId: CHAIN_ID, officeId, sequence: 1, previousRosterDigest: null, policyDigest, members: [rootMember] },
    102,
  );
  const roster2 = rosterEntry(
    {
      schema: "unveil-roster/1",
      chainId: CHAIN_ID,
      officeId,
      sequence: 2,
      previousRosterDigest: roster1.rosterDigest,
      policyDigest,
      members: [rootMember, reviewerMember],
    },
    105,
  );

  const pkg = buildPackage({
    officeId,
    disclosureId,
    version: 1,
    parentVersionDigest: null,
    authorLinkId: researcherLink.linkId,
    policyDigest,
    rosterDigest: roster2.rosterDigest,
    form: form(),
    files: inspectFiles([{ name: "design.pdf", bytes: FIXTURE_PDF }]),
  });
  const envelope = randomBytes(512);
  const originalEnvelopeHash = envelopeHash(envelope);

  const submissionStatement: StatementOf<"submission"> = {
    ...header(a.researcherDedicated, researcherLink.linkId),
    action: "submission",
    body: {
      officeId,
      disclosureId,
      version: 1,
      parentVersionDigest: null,
      versionDigest: pkg.versionDigest,
      envelopeHash: originalEnvelopeHash,
      recipientSetDigest: toHex(randomBytes(32)),
      rosterDigest: roster2.rosterDigest,
      policyDigest,
      reservationId: randomUuid(),
    },
  };
  const submissionSigned = signStatementWith(a.researcherDedicated, submissionStatement);
  const submission = anchor(submissionSigned, "submission", a.researcherDedicated, 110);

  let grant: AnchoredStatement | null = null;
  let grantEnvelope: Uint8Array | undefined;
  let grantId: string | null = null;
  if (withAcknowledgement && withGrant) {
    grantEnvelope = randomBytes(512);
    grantId = randomUuid();
    const grantStatement: StatementOf<"grant"> = {
      ...header(a.rootDedicated, rootLink.linkId),
      action: "grant",
      body: {
        officeId,
        disclosureId,
        version: 1,
        versionDigest: pkg.versionDigest,
        grantId,
        newEnvelopeHash: envelopeHash(grantEnvelope),
        recipientLinkId: reviewerLink.linkId,
        recipientAddress: a.reviewerDedicated.address,
        recipientCardDigest: reviewerMember.cardDigest,
        sourceEnvelopeHash: originalEnvelopeHash,
        rosterDigest: roster2.rosterDigest,
        originalSubmissionDigest: statementDigest(utf8(submissionSigned.payload)),
      },
    };
    grant = anchor(signStatementWith(a.rootDedicated, grantStatement), "grant", a.rootDedicated, 115);
  }

  let acknowledgement: AnchoredStatement | null = null;
  if (withAcknowledgement) {
    const ackStatement: StatementOf<"acknowledgement"> = {
      ...header(a.reviewerDedicated, reviewerLink.linkId),
      action: "acknowledgement",
      body: {
        officeId,
        disclosureId,
        version: 1,
        versionDigest: options.ackVersionDigest ?? pkg.versionDigest,
        originalEnvelopeHash,
        openedEnvelopeHash: grantEnvelope ? envelopeHash(grantEnvelope) : originalEnvelopeHash,
        submissionStatementDigest: statementDigest(utf8(submissionSigned.payload)),
        submissionTxHash: submission.anchor.txHash,
        reviewerRosterDigest: roster2.rosterDigest,
        reviewerGrantId: grantId,
        textCode: "RECEIVED_EXACT_VERSION",
      },
    };
    acknowledgement = anchor(signStatementWith(a.reviewerDedicated, ackStatement), "acknowledgement", a.reviewerDedicated, 120);
  }

  const receipt = receiptSchema.parse({
    schema: "unveil-receipt/1",
    chainId: CHAIN_ID,
    origin: ORIGIN,
    officeId,
    officeName: "Test Technology Transfer Office",
    trustKind: "demo",
    disclosureId,
    opaqueReference: "UNV-TEST-0001",
    version: 1,
    parentVersionDigest: null,
    versionDigest: pkg.versionDigest,
    originalEnvelopeHash,
    officeRoot,
    rosters: [roster1.entry, roster2.entry],
    accountLinks: [rootLink.anchored, researcherLink.anchored, reviewerLink.anchored],
    submission,
    acknowledgement,
    grant,
    cards: [],
    exportedAt: "2026-12-01T12:00:00.000Z",
    verifierVersion: "unveil-verifier/1",
  });

  const keys = new Map(Object.values(a).map((account: DedicatedAccount) => [account.address, account.pq.publicKey]));
  const reader: ChainReader = {
    lookupAnchor: async ({ txHash, signer, memo }) => {
      const tx = chain.get(txHash);
      if (!tx) return { status: "pending" };
      if (tx.memo !== memo) return { status: "rejected", reason: "MEMO_MISMATCH" };
      if (tx.signer !== signer) return { status: "rejected", reason: "SIGNER_MISMATCH" };
      return { status: "confirmed", height: tx.height, blockTime: ISSUED_AT, observedVia: DEFAULT_REST, corroborated: true };
    },
    pqKeyOf: async (address) => keys.get(address),
  };

  return { receipt, reader, pkg, envelope, grantEnvelope, actors: a };
}
