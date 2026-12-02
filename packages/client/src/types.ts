import type { Policy, RecipientCardJson, Roster } from "@unveil/shared";

export interface OperationView {
  id: string;
  type: string;
  state: string;
  targetId: string | null;
  expectedMemo: string;
  expectedSigner: string;
  txHash: string | null;
  height: string | null;
  blockTime: string | null;
  corroborated: boolean;
  lastError: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface SessionView {
  userId: string;
  qorexAddress: string;
  link: { id: string; dedicatedAddress: string; qorexAddress: string; status: "pending" | "active" | "retired" } | null;
  expiresAt: string;
}

export interface OfficeSummary {
  id: string;
  slug: string;
  publicName: string;
  publicContactUrl: string;
  trustKind: "demo" | "self_attested";
  rosterDigest: string | null;
  rosterSequence: number | null;
  policyDigest: string | null;
  acceptingDisclosures: boolean;
  ready: boolean;
}

export interface OfficeDetail {
  id: string;
  slug: string;
  publicName: string;
  publicContactUrl: string;
  trustKind: "demo" | "self_attested";
  active: boolean;
  rootAddress: string | null;
  rootStatement: { payload: string; signatures: unknown } | null;
  rootAnchor: { txHash: string; height: string | null; status: string } | null;
  policy: Policy | null;
  policyDigest: string | null;
  roster: Roster | null;
  rosterDigest: string | null;
  rosterAnchor: { txHash: string; height: string | null } | null;
}

export interface RecipientsView {
  officeId: string;
  rosterDigest: string;
  rosterSequence: number;
  policyDigest: string;
  policy: Policy;
  recipients: {
    linkId: string;
    address: string;
    roles: string[];
    displayName: string;
    recovery: boolean;
    cardId: string | null;
    card: RecipientCardJson | null;
    cardDigest: string;
  }[];
}

export interface ReservationView {
  reservationId: string;
  officeId: string;
  disclosureId: string;
  version: number;
  parentVersionDigest: string | null;
  expiresAt: string;
  rosterDigest: string;
  policyDigest: string;
  authorLinkId: string;
  recipients: { linkId: string; address: string; card: RecipientCardJson; cardDigest: string }[];
}

export interface AnchorView {
  txHash: string;
  height: string | null;
  blockTime: string | null;
  status: string;
  corroborated: boolean;
}

export interface VersionView {
  id: string;
  versionNo: number;
  versionDigest: string;
  parentDigest: string | null;
  envelopeHash: string;
  recipientSetDigest: string;
  submittedAt: string;
  isLatest: boolean;
  submission: { payloadDigest: string; payload: string; anchor: AnchorView | null };
  recipients: { linkId: string; address: string; role: string }[];
  myAccess: { originalObjectId: string | null; grants: { grantId: string; objectId: string; envelopeHash: string }[] };
  acknowledgements: { id: string; reviewerAddress: string; state: string; grantId: string | null; createdAt: string; anchor: AnchorView | null }[];
  grants: { id: string; sourceAddress: string; recipientAddress: string; recipientLinkId: string; state: string; envelopeHash: string; objectId: string; issuedAt: string; revokedAt: string | null; anchor: AnchorView | null }[];
  feedback: { id: string; type: "comment" | "revision_request"; authorAddress: string; createdAt: string; objectId: string | null }[];
}

export interface DisclosureDetail {
  id: string;
  officeId: string;
  officeName: string;
  trustKind: string;
  opaqueReference: string;
  workflowState: string;
  eventSeq: number;
  authorAddress: string;
  authorLinkId: string;
  isAuthor: boolean;
  myRoles: string[];
  assigned: boolean;
  latestVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  versions: VersionView[];
  assignments: { id: string; reviewerLinkId: string; reviewerAddress: string; state: string; assignedAt: string }[];
  events: { seq: number; type: string; actorAddress: string | null; versionId: string | null; reasonCode: string | null; createdAt: string }[];
}

export interface DisclosureSummary {
  id: string;
  officeId: string;
  officeName?: string;
  opaqueReference: string;
  workflowState: string;
  latestVersionNo: number | null;
  latestVersionDigest: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string | null;
  assignees?: string[];
}
