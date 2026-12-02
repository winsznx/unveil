import type { MessageSignature } from "@qorechain/qoresign";
import type { SealKeyPair } from "@qorechain/qoreseal";
import {
  buildPackage,
  envelopeHash,
  inspectFiles,
  openDisclosure,
  openFeedback,
  recipientSetDigest,
  sealDisclosure,
  sealFeedback,
  type FeedbackBody,
  type OpenedPackage,
} from "@unveil/crypto";
import {
  anchorCommitment,
  cardDigest,
  issueCard,
  resolveVerifiedRecipient,
  signStatementWith,
  addSignature,
  type DedicatedAccount,
  type VerifiedRecipient,
} from "@unveil/qorechain";
import {
  DOMAINS,
  Hjson,
  randomUuid,
  type DisclosureForm,
  type Policy,
  type Receipt,
  type RecipientCardJson,
  type Roster,
} from "@unveil/shared";
import type { ApiClient } from "./api.ts";
import { buildStatement } from "./statements.ts";
import type {
  DisclosureDetail,
  OfficeDetail,
  OperationView,
  RecipientsView,
  ReservationView,
  SessionView,
  VersionView,
} from "./types.ts";

/** Signs exactly the bytes it is given in QoreSign message-signing-v1 format (QoreX signArbitrary). */
export type IdentitySigner = (address: string, payload: string) => Promise<MessageSignature>;

export type Progress = (step: string) => void;

export interface PendingTx {
  operationId: string;
  memo: string;
  txBytesB64?: string;
  txHash?: string;
}

export interface ClientEnv {
  api: ApiClient;
  origin: string;
  rest: string;
  /** Absolute API origin for direct ciphertext uploads when the web host's proxy limits body size. */
  directUploadBase?: string;
  /** Persist the signed transaction before broadcast so a refresh can never cause a blind resend. */
  onPending?: (p: PendingTx) => void | Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function signIn(env: ClientEnv, qorexAddress: string, signer: IdentitySigner): Promise<SessionView> {
  const ch = await env.api.post<{ challengeId: string; payload: string }>("/auth/challenges", { address: qorexAddress, purpose: "sign-in" });
  const signature = await signer(qorexAddress, ch.payload);
  const res = await env.api.post<{ csrfToken: string }>("/auth/sessions", { challengeId: ch.challengeId, signature });
  env.api.setCsrf(res.csrfToken);
  return env.api.get<SessionView>("/auth/session");
}

/**
 * Sign the anchor transaction, persist it, broadcast, attach the hash and
 * wait until the server has reconciled it against the chain.
 */
export async function anchorOperation(env: ClientEnv, account: DedicatedAccount, op: OperationView, progress?: Progress): Promise<OperationView> {
  if (op.expectedSigner !== account.address) throw new Error("ANCHOR_SIGNER_MISMATCH");
  progress?.("Review and sign the submission commitment.");
  const res = await anchorCommitment(env.rest, account, op.expectedMemo, async (txBytes) => {
    await env.onPending?.({ operationId: op.id, memo: op.expectedMemo, txBytesB64: btoa(String.fromCharCode(...txBytes)) });
  });
  await env.onPending?.({ operationId: op.id, memo: op.expectedMemo, txHash: res.txhash });
  await env.api.post(`/operations/${op.id}/transaction`, { txHash: res.txhash });
  progress?.("Transaction sent. Waiting for confirmation on Diana.");
  return waitForOperation(env, op.id);
}

export async function waitForOperation(env: ClientEnv, operationId: string, timeoutMs = 120_000): Promise<OperationView> {
  const started = Date.now();
  let delay = 2500;
  for (;;) {
    const op = await env.api.post<OperationView>(`/operations/${operationId}/check`);
    if (["finalized", "failed", "orphaned"].includes(op.state)) return op;
    if (Date.now() - started > timeoutMs) return op;
    await sleep(delay);
    delay = Math.min(delay * 1.5, 10_000);
  }
}

export async function publishCard(env: ClientEnv, account: DedicatedAccount): Promise<{ id: string; cardDigest: string }> {
  const card = issueCard(account);
  return env.api.post("/accounts/cards", { card });
}

export async function linkAccount(env: ClientEnv, qorexAddress: string, signer: IdentitySigner, account: DedicatedAccount, progress?: Progress): Promise<OperationView> {
  const ch = await env.api.post<{ challengeId: string; payload: string }>("/auth/challenges", {
    address: qorexAddress,
    purpose: "account-link",
    dedicatedAddress: account.address,
  });
  progress?.("Approve the account link in QoreX.");
  const qorexSig = await signer(qorexAddress, ch.payload);
  const statement = JSON.parse(ch.payload);
  const signed = addSignature(signStatementWith(account, statement), qorexAddress, qorexSig);
  if (signed.payload !== ch.payload) throw new Error("LINK_PAYLOAD_CHANGED");
  const op = await env.api.post<OperationView>("/accounts/links", { challengeId: ch.challengeId, signed, idempotencyKey: randomUuid() });
  return anchorOperation(env, account, op, progress);
}

export interface CreateOfficeInput {
  publicName: string;
  slug: string;
  publicContactUrl: string;
  instructions: string;
  linkId: string;
  qorexAddress: string;
  displayName: string;
  questions?: Policy["questions"];
}

export function rosterDigestOf(roster: Roster): string {
  return Hjson(DOMAINS.roster, roster);
}
export function policyDigestOf(policy: Policy): string {
  return Hjson(DOMAINS.policy, policy);
}

export async function createOffice(env: ClientEnv, account: DedicatedAccount, input: CreateOfficeInput, progress?: Progress) {
  const officeId = randomUuid();
  const card = issueCard(account);
  await env.api.post("/accounts/cards", { card });
  const policy: Policy = {
    schema: "unveil-policy/1",
    officeId,
    sequence: 1,
    previousPolicyDigest: null,
    instructions: input.instructions,
    questions: input.questions ?? [],
    intakeRoles: ["admin", "intake"],
    recoveryLinkIds: [],
    retentionDays: 90,
    acceptingDisclosures: true,
    exportDisclaimer: "Derived human-readable copy. Verify against the canonical disclosure package.",
  };
  const policyDigest = policyDigestOf(policy);
  const roster: Roster = {
    schema: "unveil-roster/1",
    chainId: "qorechain-diana",
    officeId,
    sequence: 1,
    previousRosterDigest: null,
    policyDigest,
    members: [
      { linkId: input.linkId, address: account.address, qorexAddress: input.qorexAddress, roles: ["admin", "intake", "reviewer"], cardDigest: cardDigest(card), displayName: input.displayName },
    ],
  };
  const rootSigned = signStatementWith(
    account,
    buildStatement("office-root", env.origin, account.address, input.linkId, {
      officeId,
      publicNameDigest: Hjson(DOMAINS.officeName, { publicName: input.publicName, publicContactUrl: input.publicContactUrl }),
      rootAddress: account.address,
      rootLinkId: input.linkId,
      policyDigest,
      trustKind: "demo",
    }),
  );
  const rosterSigned = signStatementWith(
    account,
    buildStatement("roster", env.origin, account.address, input.linkId, {
      officeId,
      sequence: 1,
      previousRosterDigest: null,
      rosterDigest: rosterDigestOf(roster),
      policyDigest,
    }),
  );
  const res = await env.api.post<{ rootOperation: OperationView; rosterOperation: OperationView }>("/offices", {
    officeId,
    slug: input.slug,
    publicName: input.publicName,
    publicContactUrl: input.publicContactUrl,
    policy,
    roster,
    rootSigned,
    rosterSigned,
    idempotencyKey: randomUuid(),
  });
  progress?.("Anchoring the office trust root on Diana.");
  const root = await anchorOperation(env, account, res.rootOperation, progress);
  progress?.("Anchoring the signed roster on Diana.");
  const rost = await anchorOperation(env, account, res.rosterOperation, progress);
  return { officeId, root, roster: rost };
}

/** Publish a new roster (and optionally policy). Used for invites, role changes and removals. */
export async function publishRoster(
  env: ClientEnv,
  account: DedicatedAccount,
  linkId: string,
  officeId: string,
  next: (current: { roster: Roster; policy: Policy }) => { members: Roster["members"]; policy?: Omit<Policy, "sequence" | "previousPolicyDigest" | "officeId" | "schema"> },
  progress?: Progress,
) {
  const office = await env.api.get<OfficeDetail>(`/offices/${officeId}`);
  if (!office.roster || !office.policy || !office.rosterDigest || !office.policyDigest) throw new Error("OFFICE_NOT_READY");
  const change = next({ roster: office.roster, policy: office.policy });
  const policy: Policy = change.policy
    ? { ...change.policy, schema: "unveil-policy/1", officeId, sequence: office.policy.sequence + 1, previousPolicyDigest: office.policyDigest }
    : office.policy;
  const policyDigest = policyDigestOf(policy);
  const members = [...change.members].sort((a, b) => (a.address < b.address ? -1 : 1));
  const roster: Roster = {
    schema: "unveil-roster/1",
    chainId: "qorechain-diana",
    officeId,
    sequence: office.roster.sequence + 1,
    previousRosterDigest: office.rosterDigest,
    policyDigest,
    members,
  };
  const signed = signStatementWith(
    account,
    buildStatement("roster", env.origin, account.address, linkId, {
      officeId,
      sequence: roster.sequence,
      previousRosterDigest: office.rosterDigest,
      rosterDigest: rosterDigestOf(roster),
      policyDigest,
    }),
  );
  const op = await env.api.post<OperationView>(`/offices/${officeId}/rosters`, { roster, policy, signed, idempotencyKey: randomUuid() });
  return anchorOperation(env, account, op, progress);
}

export async function inviteMember(env: ClientEnv, account: DedicatedAccount, linkId: string, officeId: string, invitedQorexAddress: string, role: "admin" | "intake" | "reviewer" | "recovery") {
  const office = await env.api.get<OfficeDetail>(`/offices/${officeId}`);
  const signed = signStatementWith(
    account,
    buildStatement("invite", env.origin, account.address, linkId, { officeId, inviteId: randomUuid(), invitedQorexAddress, role, rosterDigest: office.rosterDigest as string }),
  );
  return env.api.post<{ id: string }>(`/offices/${officeId}/invitations`, { signed });
}

export async function acceptInvite(env: ClientEnv, account: DedicatedAccount, linkId: string, invite: { id: string; officeId: string; role: "admin" | "intake" | "reviewer" | "recovery" }) {
  const me = await env.api.get<{ cards: { cardDigest: string; status: string; accountLinkId: string }[] }>("/accounts/me");
  const card = me.cards.find((c) => c.status === "current" && c.accountLinkId === linkId);
  if (!card) throw new Error("NO_CURRENT_CARD");
  const signed = signStatementWith(
    account,
    buildStatement("accept", env.origin, account.address, linkId, { officeId: invite.officeId, inviteId: invite.id, linkId, role: invite.role, cardDigest: card.cardDigest }),
  );
  return env.api.post(`/invitations/${invite.id}/accept`, { signed });
}

/** Never substitutes a cached card: every recipient is re-resolved against the chain now. */
export async function verifyRecipients(rest: string, recipients: { address: string; card: RecipientCardJson }[]): Promise<VerifiedRecipient[]> {
  return Promise.all(recipients.map((r) => resolveVerifiedRecipient(rest, r.address, r.card)));
}

export interface SubmitInput {
  disclosureId: string;
  form: DisclosureForm;
  files: { name: string; bytes: Uint8Array }[];
  recipientLinkIds: string[];
  expectedLatestDigest: string | null;
  rosterDigest: string;
  policyDigest: string;
}

export async function submitVersion(env: ClientEnv, account: DedicatedAccount, linkId: string, input: SubmitInput, progress?: Progress) {
  const inspected = inspectFiles(input.files);
  progress?.("Checking recipient keys on Diana.");
  const r = await env.api.post<ReservationView>(`/disclosures/${input.disclosureId}/reservations`, {
    expectedLatestDigest: input.expectedLatestDigest,
    rosterDigest: input.rosterDigest,
    policyDigest: input.policyDigest,
    recipientLinkIds: input.recipientLinkIds,
  });
  const verified = await verifyRecipients(env.rest, r.recipients);
  progress?.("Encrypting your disclosure on this device.");
  const built = buildPackage({
    officeId: r.officeId,
    disclosureId: r.disclosureId,
    version: r.version,
    parentVersionDigest: r.parentVersionDigest,
    authorLinkId: linkId,
    policyDigest: r.policyDigest,
    rosterDigest: r.rosterDigest,
    form: input.form,
    files: inspected,
  });
  const ctx = { officeId: r.officeId, disclosureId: r.disclosureId, version: r.version, versionDigest: built.versionDigest };
  const envelope = sealDisclosure(built.packageBytes, verified, ctx);
  const envHash = envelopeHash(envelope);
  progress?.("Uploading encrypted files. Only encrypted data is sent to the service.");
  const objectId = await uploadCiphertext(env, "disclosure", envelope, r.officeId);
  const recheck = await verifyRecipients(env.rest, r.recipients);
  if (recheck.some((v, i) => v.mlkemFingerprint !== verified[i]?.mlkemFingerprint)) throw new Error("RECIPIENT_KEY_CHANGED");
  const signed = signStatementWith(
    account,
    buildStatement("submission", env.origin, account.address, linkId, {
      officeId: r.officeId,
      disclosureId: r.disclosureId,
      version: r.version,
      parentVersionDigest: r.parentVersionDigest,
      versionDigest: built.versionDigest,
      envelopeHash: envHash,
      recipientSetDigest: recipientSetDigest(verified),
      rosterDigest: r.rosterDigest,
      policyDigest: r.policyDigest,
      reservationId: r.reservationId,
    }),
  );
  const op = await env.api.post<OperationView>(`/disclosures/${input.disclosureId}/submissions`, { reservationId: r.reservationId, objectId, signed, idempotencyKey: randomUuid() });
  const done = await anchorOperation(env, account, op, progress);
  return { operation: done, versionDigest: built.versionDigest, envelopeHash: envHash, manifest: built.manifest, packageBytes: built.packageBytes };
}

export async function uploadCiphertext(env: ClientEnv, kind: "draft" | "disclosure" | "grant" | "feedback", envelope: Uint8Array, officeId: string | null): Promise<string> {
  const up = await env.api.post<{ objectId: string; uploadToken: string }>("/objects/uploads", {
    kind,
    byteLength: envelope.length,
    ciphertextHash: envelopeHash(envelope),
    officeId,
  });
  if (env.directUploadBase) {
    const res = await fetch(`${env.directUploadBase}/api/v1/objects/${up.objectId}/content`, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream", "x-upload-token": up.uploadToken },
      body: envelope as unknown as BodyInit,
      credentials: "omit",
    });
    if (!res.ok) throw new Error(`UPLOAD_FAILED ${res.status}`);
  } else {
    await env.api.put(`/objects/${up.objectId}/content`, envelope, { "x-upload-token": up.uploadToken });
  }
  return up.objectId;
}

export interface OpenedVersion {
  opened: OpenedPackage;
  envelopeHash: string;
  grantId: string | null;
}

/** Downloads ciphertext, checks its digest against the committed value, then decrypts and verifies the manifest. */
export async function openVersion(env: ClientEnv, d: DisclosureDetail, v: VersionView, keyring: SealKeyPair[]): Promise<OpenedVersion> {
  const grant = v.myAccess.grants[0];
  const objectId = v.myAccess.originalObjectId ?? grant?.objectId;
  if (!objectId) throw new Error("NO_ACCESS");
  const expectedHash = v.myAccess.originalObjectId ? v.envelopeHash : (grant?.envelopeHash as string);
  const envelope = await env.api.get<Uint8Array>(`/objects/${objectId}/content`);
  if (envelopeHash(envelope) !== expectedHash) throw new Error("INTEGRITY_FAILED");
  const opened = openDisclosure(envelope, keyring, { officeId: d.officeId, disclosureId: d.id, version: v.versionNo, versionDigest: v.versionDigest });
  return { opened, envelopeHash: expectedHash, grantId: v.myAccess.originalObjectId ? null : (grant?.grantId ?? null) };
}

export async function acknowledge(env: ClientEnv, account: DedicatedAccount, linkId: string, d: DisclosureDetail, v: VersionView, opened: OpenedVersion, progress?: Progress) {
  if (opened.opened.versionDigest !== v.versionDigest) throw new Error("INTEGRITY_FAILED");
  const office = await env.api.get<OfficeDetail>(`/offices/${d.officeId}`);
  if (!v.submission.anchor?.txHash) throw new Error("SUBMISSION_NOT_CONFIRMED");
  const signed = signStatementWith(
    account,
    buildStatement("acknowledgement", env.origin, account.address, linkId, {
      officeId: d.officeId,
      disclosureId: d.id,
      version: v.versionNo,
      versionDigest: v.versionDigest,
      originalEnvelopeHash: v.envelopeHash,
      openedEnvelopeHash: opened.envelopeHash,
      submissionStatementDigest: v.submission.payloadDigest,
      submissionTxHash: v.submission.anchor.txHash,
      reviewerRosterDigest: office.rosterDigest as string,
      reviewerGrantId: opened.grantId,
      textCode: "RECEIVED_EXACT_VERSION",
    }),
  );
  const op = await env.api.post<OperationView>(`/versions/${v.id}/acknowledgements`, { signed, idempotencyKey: randomUuid() });
  return anchorOperation(env, account, op, progress);
}

export async function grantAccess(
  env: ClientEnv,
  account: DedicatedAccount,
  linkId: string,
  d: DisclosureDetail,
  v: VersionView,
  opened: OpenedVersion,
  recipient: { linkId: string; address: string; card: RecipientCardJson },
  progress?: Progress,
) {
  const [verified] = await verifyRecipients(env.rest, [recipient]);
  if (!verified) throw new Error("RECIPIENT_INVALID");
  const { zipPackage } = await import("@unveil/crypto");
  const pkg = zipPackage(opened.opened.manifest, opened.opened.files);
  const envelope = sealDisclosure(pkg, [verified], { officeId: d.officeId, disclosureId: d.id, version: v.versionNo, versionDigest: v.versionDigest });
  const objectId = await uploadCiphertext(env, "grant", envelope, d.officeId);
  const office = await env.api.get<OfficeDetail>(`/offices/${d.officeId}`);
  const signed = signStatementWith(
    account,
    buildStatement("grant", env.origin, account.address, linkId, {
      officeId: d.officeId,
      disclosureId: d.id,
      version: v.versionNo,
      versionDigest: v.versionDigest,
      grantId: randomUuid(),
      newEnvelopeHash: envelopeHash(envelope),
      recipientLinkId: recipient.linkId,
      recipientAddress: recipient.address,
      recipientCardDigest: verified.cardDigest,
      sourceEnvelopeHash: opened.envelopeHash,
      rosterDigest: office.rosterDigest as string,
      originalSubmissionDigest: v.submission.payloadDigest,
    }),
  );
  const op = await env.api.post<OperationView>(`/versions/${v.id}/grants`, { objectId, signed, idempotencyKey: randomUuid() });
  return anchorOperation(env, account, op, progress);
}

export async function sendFeedback(
  env: ClientEnv,
  account: DedicatedAccount,
  linkId: string,
  d: DisclosureDetail,
  v: VersionView,
  type: "comment" | "revision_request",
  text: string,
  recipients: { linkId: string; address: string; card: RecipientCardJson }[],
) {
  const verified = await verifyRecipients(env.rest, recipients);
  const feedbackId = randomUuid();
  const body: FeedbackBody = { schema: "unveil-feedback/1", feedbackId, type, text, authorAddress: account.address, createdAt: new Date().toISOString() };
  const envelope = sealFeedback(body, verified, { officeId: d.officeId, disclosureId: d.id, version: v.versionNo, versionDigest: v.versionDigest, feedbackId });
  const objectId = await uploadCiphertext(env, "feedback", envelope, d.officeId);
  const office = await env.api.get<OfficeDetail>(`/offices/${d.officeId}`);
  const signed = signStatementWith(
    account,
    buildStatement("feedback", env.origin, account.address, linkId, {
      officeId: d.officeId,
      disclosureId: d.id,
      version: v.versionNo,
      versionDigest: v.versionDigest,
      feedbackEnvelopeHash: envelopeHash(envelope),
      recipientSetDigest: recipientSetDigest(verified),
      rosterDigest: office.rosterDigest as string,
      feedbackType: type,
    }),
  );
  return env.api.post<{ id: string }>(`/versions/${v.id}/feedback`, { feedbackId, objectId, recipientLinkIds: recipients.map((r) => r.linkId), signed });
}

export async function readFeedback(env: ClientEnv, d: DisclosureDetail, v: VersionView, f: VersionView["feedback"][number], keyring: SealKeyPair[]) {
  if (!f.objectId) throw new Error("NO_ACCESS");
  const envelope = await env.api.get<Uint8Array>(`/objects/${f.objectId}/content`);
  return openFeedback(envelope, keyring, { officeId: d.officeId, disclosureId: d.id, version: v.versionNo, versionDigest: v.versionDigest, feedbackId: f.id });
}

export async function assignReviewer(env: ClientEnv, account: DedicatedAccount, linkId: string, d: DisclosureDetail, assigneeLinkId: string) {
  const latest = d.versions.find((v) => v.isLatest);
  const office = await env.api.get<OfficeDetail>(`/offices/${d.officeId}`);
  const signed = signStatementWith(
    account,
    buildStatement("assignment", env.origin, account.address, linkId, {
      officeId: d.officeId,
      disclosureId: d.id,
      versionDigest: latest?.versionDigest as string,
      assigneeLinkId,
      rosterDigest: office.rosterDigest as string,
      expectedEventSeq: d.eventSeq,
    }),
  );
  return env.api.post<DisclosureDetail>(`/disclosures/${d.id}/assignments`, { signed });
}

export async function setStatus(env: ClientEnv, account: DedicatedAccount, linkId: string, d: DisclosureDetail, status: "close" | "reopen" | "withdraw") {
  const latest = d.versions.find((v) => v.isLatest);
  const office = status === "withdraw" ? null : await env.api.get<OfficeDetail>(`/offices/${d.officeId}`);
  const signed = signStatementWith(
    account,
    buildStatement("status", env.origin, account.address, linkId, {
      officeId: d.officeId,
      disclosureId: d.id,
      versionDigest: latest?.versionDigest as string,
      status,
      rosterDigest: office?.rosterDigest ?? null,
      expectedEventSeq: d.eventSeq,
    }),
  );
  return env.api.post<DisclosureDetail>(`/disclosures/${d.id}/status`, { signed });
}

export const fetchReceipt = (env: ClientEnv, versionId: string, acknowledgementId?: string) =>
  env.api.get<Receipt>(`/versions/${versionId}/receipt${acknowledgementId ? `?acknowledgementId=${acknowledgementId}` : ""}`);

