import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (v) => Buffer.from(v),
  fromDriver: (v) => new Uint8Array(v),
});

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  qorexAddress: text("qorex_address").notNull().unique(),
  displayName: text("display_name"),
  createdAt: createdAt(),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
});

export const authChallenges = pgTable("auth_challenges", {
  id: id(),
  nonceHash: text("nonce_hash").notNull().unique(),
  expectedAddress: text("expected_address").notNull(),
  purpose: text("purpose", { enum: ["sign-in", "account-link"] }).notNull(),
  origin: text("origin").notNull(),
  sessionId: uuid("session_id"),
  payload: text("payload").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    tokenHash: text("token_hash").notNull().unique(),
    csrfHash: text("csrf_hash").notNull(),
    qorexAddress: text("qorex_address").notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("sessions_user_idx").on(t.userId, t.expiresAt)],
);

export const statements = pgTable(
  "statements",
  {
    id: id(),
    action: text("action").notNull(),
    chainId: text("chain_id").notNull(),
    actorAddress: text("actor_address").notNull(),
    payload: text("payload").notNull(),
    payloadDigest: text("payload_digest").notNull().unique(),
    signatures: jsonb("signatures").notNull(),
    signedEventDigest: text("signed_event_digest").notNull().unique(),
    nonce: text("nonce").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("statements_nonce_uq").on(t.actorAddress, t.nonce, t.action)],
);

export const chainAnchors = pgTable(
  "chain_anchors",
  {
    id: id(),
    statementId: uuid("statement_id").notNull().references(() => statements.id),
    action: text("action").notNull(),
    chainId: text("chain_id").notNull(),
    txHash: text("tx_hash").notNull().unique(),
    expectedMemo: text("expected_memo").notNull(),
    expectedSigner: text("expected_signer").notNull(),
    height: bigint("height", { mode: "bigint" }),
    blockTime: text("block_time"),
    status: text("status", { enum: ["pending", "confirmed", "rejected", "indeterminate", "orphaned"] }).notNull(),
    observedVia: text("observed_via"),
    corroborated: boolean("corroborated").notNull().default(false),
    observedAt: timestamp("observed_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: createdAt(),
  },
  (t) => [index("anchors_status_idx").on(t.status, t.observedAt)],
);

export const accountLinks = pgTable("account_links", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  qorexAddress: text("qorex_address").notNull(),
  dedicatedAddress: text("dedicated_address").notNull().unique(),
  statementId: uuid("statement_id").notNull().references(() => statements.id),
  anchorId: uuid("anchor_id").references(() => chainAnchors.id),
  status: text("status", { enum: ["pending", "active", "retired"] }).notNull(),
  createdAt: createdAt(),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
});

export const keyCards = pgTable(
  "key_cards",
  {
    id: id(),
    accountLinkId: uuid("account_link_id").notNull().references(() => accountLinks.id),
    address: text("address").notNull(),
    card: jsonb("card").notNull(),
    cardDigest: text("card_digest").notNull().unique(),
    kemFingerprint: text("kem_fingerprint").notNull(),
    kemRegisteredHeight: bigint("kem_registered_height", { mode: "bigint" }).notNull(),
    observedHeight: bigint("observed_height", { mode: "bigint" }).notNull(),
    status: text("status", { enum: ["current", "retired"] }).notNull(),
    published: boolean("published").notNull().default(true),
    createdAt: createdAt(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
  },
  (t) => [index("cards_link_idx").on(t.accountLinkId, t.status)],
);

export const offices = pgTable("offices", {
  id: uuid("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  publicName: text("public_name").notNull(),
  publicContactUrl: text("public_contact_url").notNull(),
  trustKind: text("trust_kind", { enum: ["demo", "self_attested"] }).notNull(),
  rootLinkId: uuid("root_link_id").notNull().references(() => accountLinks.id),
  rootStatementId: uuid("root_statement_id").notNull().references(() => statements.id),
  rootAnchorId: uuid("root_anchor_id").references(() => chainAnchors.id),
  currentRosterId: uuid("current_roster_id"),
  active: boolean("active").notNull().default(false),
  createdAt: createdAt(),
});

export const officePolicies = pgTable(
  "office_policies",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    sequence: integer("sequence").notNull(),
    policy: jsonb("policy").notNull(),
    policyDigest: text("policy_digest").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("policies_seq_uq").on(t.officeId, t.sequence)],
);

export const rosters = pgTable(
  "rosters",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    sequence: integer("sequence").notNull(),
    previousDigest: text("previous_digest"),
    policyId: uuid("policy_id").notNull().references(() => officePolicies.id),
    roster: jsonb("roster").notNull(),
    rosterDigest: text("roster_digest").notNull().unique(),
    statementId: uuid("statement_id").notNull().references(() => statements.id),
    anchorId: uuid("anchor_id").notNull().references(() => chainAnchors.id),
    status: text("status", { enum: ["pending", "active", "superseded", "rejected"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("rosters_seq_uq").on(t.officeId, t.sequence)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    accountLinkId: uuid("account_link_id").notNull().references(() => accountLinks.id),
    role: text("role", { enum: ["admin", "intake", "reviewer", "recovery"] }).notNull(),
    status: text("status", { enum: ["active", "revoked"] }).notNull(),
    joinedRosterId: uuid("joined_roster_id").notNull().references(() => rosters.id),
    revokedRosterId: uuid("revoked_roster_id").references(() => rosters.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("memberships_office_idx").on(t.officeId, t.accountLinkId, t.status),
    uniqueIndex("memberships_active_uq").on(t.officeId, t.accountLinkId, t.role).where(sql`status = 'active'`),
  ],
);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey(),
  officeId: uuid("office_id").notNull().references(() => offices.id),
  invitedQorexAddress: text("invited_qorex_address").notNull(),
  role: text("role", { enum: ["admin", "intake", "reviewer", "recovery"] }).notNull(),
  inviteStatementId: uuid("invite_statement_id").notNull().references(() => statements.id),
  acceptanceStatementId: uuid("acceptance_statement_id").references(() => statements.id),
  acceptedLinkId: uuid("accepted_link_id").references(() => accountLinks.id),
  state: text("state", { enum: ["invited", "accepted_pending_roster", "active", "revoked", "expired"] }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const disclosures = pgTable(
  "disclosures",
  {
    id: uuid("id").primaryKey(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    authorUserId: uuid("author_user_id").notNull().references(() => users.id),
    authorLinkId: uuid("author_link_id").notNull().references(() => accountLinks.id),
    opaqueReference: text("opaque_reference").notNull(),
    latestVersionId: uuid("latest_version_id"),
    workflowState: text("workflow_state", {
      enum: ["draft", "awaiting_review", "in_review", "revision_requested", "acknowledged", "closed", "withdrawn"],
    }).notNull(),
    eventSeq: integer("event_seq").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("disclosures_ref_uq").on(t.officeId, t.opaqueReference),
    index("disclosures_office_idx").on(t.officeId, t.workflowState, t.updatedAt),
    index("disclosures_author_idx").on(t.authorUserId, t.updatedAt),
  ],
);

export const objects = pgTable(
  "objects",
  {
    id: id(),
    officeId: uuid("office_id").references(() => offices.id),
    ownerUserId: uuid("owner_user_id").notNull().references(() => users.id),
    storageKey: text("storage_key").notNull().unique(),
    kind: text("kind", { enum: ["draft", "disclosure", "grant", "feedback"] }).notNull(),
    ciphertextHash: text("ciphertext_hash").notNull(),
    byteLength: integer("byte_length").notNull(),
    state: text("state", { enum: ["staged", "uploaded", "committed", "deleting", "deleted"] }).notNull(),
    uploadTokenHash: text("upload_token_hash"),
    createdAt: createdAt(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    deleteAfter: timestamp("delete_after", { withTimezone: true }),
  },
  (t) => [index("objects_state_idx").on(t.state, t.deleteAfter)],
);

export const drafts = pgTable("drafts", {
  id: uuid("id").primaryKey(),
  ownerUserId: uuid("owner_user_id").notNull().references(() => users.id),
  officeId: uuid("office_id").notNull().references(() => offices.id),
  disclosureId: uuid("disclosure_id").references(() => disclosures.id),
  revisionOfVersionId: uuid("revision_of_version_id"),
  objectId: uuid("object_id").notNull().references(() => objects.id),
  draftSeq: integer("draft_seq").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const reservations = pgTable(
  "reservations",
  {
    id: id(),
    disclosureId: uuid("disclosure_id").notNull().references(() => disclosures.id),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    actorLinkId: uuid("actor_link_id").notNull().references(() => accountLinks.id),
    targetVersion: integer("target_version").notNull(),
    parentDigest: text("parent_digest"),
    rosterId: uuid("roster_id").notNull().references(() => rosters.id),
    policyId: uuid("policy_id").notNull().references(() => officePolicies.id),
    recipientCardIds: jsonb("recipient_card_ids").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    state: text("state", { enum: ["active", "consumed", "cancelled", "expired"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reservations_active_uq").on(t.disclosureId).where(sql`state = 'active'`)],
);

export const versions = pgTable(
  "versions",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    disclosureId: uuid("disclosure_id").notNull().references(() => disclosures.id),
    versionNo: integer("version_no").notNull(),
    predecessorId: uuid("predecessor_id"),
    versionDigest: text("version_digest").notNull(),
    parentDigest: text("parent_digest"),
    envelopeHash: text("envelope_hash").notNull(),
    objectId: uuid("object_id").notNull().references(() => objects.id),
    submissionStatementId: uuid("submission_statement_id").notNull().references(() => statements.id),
    anchorId: uuid("anchor_id").notNull().references(() => chainAnchors.id),
    rosterId: uuid("roster_id").notNull().references(() => rosters.id),
    policyId: uuid("policy_id").notNull().references(() => officePolicies.id),
    recipientSetDigest: text("recipient_set_digest").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("versions_no_uq").on(t.disclosureId, t.versionNo),
    uniqueIndex("versions_digest_uq").on(t.disclosureId, t.versionDigest),
  ],
);

export const recipientSnapshots = pgTable("recipient_snapshots", {
  id: id(),
  officeId: uuid("office_id").notNull().references(() => offices.id),
  reservationId: uuid("reservation_id").references(() => reservations.id),
  versionId: uuid("version_id").references(() => versions.id),
  recipientLinkId: uuid("recipient_link_id").notNull().references(() => accountLinks.id),
  cardId: uuid("card_id").notNull().references(() => keyCards.id),
  roleAtSeal: text("role_at_seal").notNull(),
  observedHeight: bigint("observed_height", { mode: "bigint" }).notNull(),
});

export const operations = pgTable(
  "operations",
  {
    id: id(),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    officeId: uuid("office_id").references(() => offices.id),
    targetId: uuid("target_id"),
    operationType: text("operation_type", {
      enum: ["account-link", "office-root", "roster", "submission", "acknowledgement", "grant"],
    }).notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    state: text("state", {
      enum: ["statement_signed", "pending", "broadcast_unknown", "confirmed", "finalized", "failed", "expired", "cancelled_before_broadcast", "orphaned"],
    }).notNull(),
    reservationId: uuid("reservation_id").references(() => reservations.id),
    objectId: uuid("object_id").references(() => objects.id),
    statementId: uuid("statement_id").notNull().references(() => statements.id),
    anchorId: uuid("anchor_id").references(() => chainAnchors.id),
    context: jsonb("context").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("operations_idem_uq").on(t.actorUserId, t.operationType, t.idempotencyKey),
    index("operations_state_idx").on(t.state, t.nextCheckAt),
  ],
);

export const assignments = pgTable(
  "assignments",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    disclosureId: uuid("disclosure_id").notNull().references(() => disclosures.id),
    reviewerLinkId: uuid("reviewer_link_id").notNull().references(() => accountLinks.id),
    statementId: uuid("statement_id").notNull().references(() => statements.id),
    state: text("state", { enum: ["active", "ended"] }).notNull(),
    assignedAt: createdAt(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("assignments_active_uq").on(t.disclosureId, t.reviewerLinkId).where(sql`state = 'active'`)],
);

export const accessGrants = pgTable(
  "access_grants",
  {
    id: uuid("id").primaryKey(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    versionId: uuid("version_id").notNull().references(() => versions.id),
    sourceLinkId: uuid("source_link_id").notNull().references(() => accountLinks.id),
    recipientLinkId: uuid("recipient_link_id").notNull().references(() => accountLinks.id),
    sourceObjectId: uuid("source_object_id").notNull().references(() => objects.id),
    objectId: uuid("object_id").notNull().references(() => objects.id),
    envelopeHash: text("envelope_hash").notNull(),
    statementId: uuid("statement_id").notNull().references(() => statements.id),
    anchorId: uuid("anchor_id").notNull().references(() => chainAnchors.id),
    rosterId: uuid("roster_id").notNull().references(() => rosters.id),
    state: text("state", { enum: ["pending", "active", "revoked", "rejected"] }).notNull(),
    issuedAt: createdAt(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("grants_version_idx").on(t.versionId, t.recipientLinkId, t.state)],
);

export const feedback = pgTable("feedback", {
  id: uuid("id").primaryKey(),
  officeId: uuid("office_id").notNull().references(() => offices.id),
  versionId: uuid("version_id").notNull().references(() => versions.id),
  authorLinkId: uuid("author_link_id").notNull().references(() => accountLinks.id),
  objectId: uuid("object_id").notNull().references(() => objects.id),
  statementId: uuid("statement_id").notNull().references(() => statements.id),
  type: text("type", { enum: ["comment", "revision_request"] }).notNull(),
  recipientLinkIds: jsonb("recipient_link_ids").notNull(),
  createdAt: createdAt(),
});

export const acknowledgements = pgTable(
  "acknowledgements",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    versionId: uuid("version_id").notNull().references(() => versions.id),
    reviewerLinkId: uuid("reviewer_link_id").notNull().references(() => accountLinks.id),
    grantId: uuid("grant_id").references(() => accessGrants.id),
    statementId: uuid("statement_id").notNull().references(() => statements.id).unique(),
    anchorId: uuid("anchor_id").notNull().references(() => chainAnchors.id),
    rosterId: uuid("roster_id").notNull().references(() => rosters.id),
    state: text("state", { enum: ["pending", "confirmed_current", "confirmed_historic", "rejected"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("acks_version_idx").on(t.versionId)],
);

export const events = pgTable(
  "events",
  {
    id: id(),
    officeId: uuid("office_id").notNull().references(() => offices.id),
    disclosureId: uuid("disclosure_id").notNull().references(() => disclosures.id),
    eventSeq: integer("event_seq").notNull(),
    actorLinkId: uuid("actor_link_id").references(() => accountLinks.id),
    eventType: text("event_type").notNull(),
    versionId: uuid("version_id").references(() => versions.id),
    statementId: uuid("statement_id").references(() => statements.id),
    reasonCode: text("reason_code"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("events_seq_uq").on(t.disclosureId, t.eventSeq)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    officeId: uuid("office_id").references(() => offices.id),
    disclosureId: uuid("disclosure_id").references(() => disclosures.id),
    eventId: uuid("event_id").notNull().references(() => events.id),
    type: text("type").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("notifications_uq").on(t.eventId, t.userId), index("notifications_user_idx").on(t.userId, t.readAt, t.createdAt)],
);

export const outbox = pgTable("outbox", {
  id: id(),
  eventId: uuid("event_id").notNull().references(() => events.id),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const securityAudit = pgTable("security_audit", {
  id: id(),
  actorUserId: uuid("actor_user_id"),
  officeId: uuid("office_id"),
  action: text("action").notNull(),
  targetOpaqueId: text("target_opaque_id"),
  outcome: text("outcome").notNull(),
  requestId: text("request_id").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});
