/**
 * Live Diana scenarios L1 to L5. Runs the same client flows the browser uses
 * against a running API and worker. Identity signatures use QoreSign
 * message-signing-v1, the format QoreX signArbitrary returns; dedicated
 * accounts are separate keys. Key files stay in internal/live (git-ignored).
 *
 *   APP_ORIGIN=http://localhost:3000 API_BASE=http://127.0.0.1:4000 pnpm test:live
 */
import { readFileSync, writeFileSync } from "node:fs";
import { generateSealKeys } from "@qorechain/qoreseal";
import { signMessage } from "@qorechain/qoresign";
import {
  ApiClient,
  ClientApiError,
  acceptInvite,
  acknowledge,
  assignReviewer,
  createOffice,
  fetchReceipt,
  grantAccess,
  inviteMember,
  linkAccount,
  openVersion,
  publishCard,
  publishRoster,
  readFeedback,
  sendFeedback,
  signIn,
  submitVersion,
  type ClientEnv,
  type DisclosureDetail,
  type IdentitySigner,
  type RecipientsView,
} from "@unveil/client";
import { OpenFailedError, openDisclosure } from "@unveil/crypto";
import {
  accountFromMnemonic,
  accountState,
  balance,
  kemStatus,
  pqStatus,
  registerKemKey,
  registerPqKey,
  sendTokens,
  waitForCommit,
  withSealIndex,
  type DedicatedAccount,
} from "@unveil/qorechain";
import { verifyReceipt } from "@unveil/receipts";
import { CHAIN_ID, DEFAULT_REST, DEFAULT_SECONDARY_REST, randomUuid, sha3Hex, toHex, type DisclosureForm } from "@unveil/shared";

const REST = DEFAULT_REST;
const ORIGIN = process.env.APP_ORIGIN ?? "http://localhost:3000";
const API = process.env.API_BASE ?? "http://127.0.0.1:4000";
const KEYS = new URL("../../internal/live/", import.meta.url);
const EVIDENCE = new URL("../../internal/live/evidence.json", import.meta.url);

interface Case {
  id: string;
  title: string;
  expected: string;
  observed: string;
  pass: boolean;
  ms: number;
  tx?: string[];
}
const cases: Case[] = [];
const timings: Record<string, number[]> = {};

function load(name: string): DedicatedAccount {
  const f = JSON.parse(readFileSync(new URL(`${name}.json`, KEYS), "utf8")) as { mnemonic: string; sealIndexes: number[] };
  return accountFromMnemonic(f.mnemonic, f.sealIndexes);
}

function saveSealIndexes(name: string, indexes: number[]) {
  const url = new URL(`${name}.json`, KEYS);
  const f = JSON.parse(readFileSync(url, "utf8"));
  writeFileSync(url, JSON.stringify({ ...f, sealIndexes: indexes }, null, 2), { mode: 0o600 });
}

async function step<T>(id: string, title: string, expected: string, fn: () => Promise<{ observed: string; pass: boolean; tx?: string[]; value?: T }>): Promise<T | undefined> {
  const t = Date.now();
  try {
    const r = await fn();
    cases.push({ id, title, expected, observed: r.observed, pass: r.pass, ms: Date.now() - t, tx: r.tx });
    console.log(`${r.pass ? "PASS" : "FAIL"} ${id} ${title}: ${r.observed} (${Date.now() - t} ms)`);
    return r.value;
  } catch (err) {
    const msg = err instanceof ClientApiError ? `${err.status} ${err.code} ${err.message}` : (err as Error).message;
    cases.push({ id, title, expected, observed: `error: ${msg}`, pass: false, ms: Date.now() - t });
    console.log(`FAIL ${id} ${title}: error: ${msg}`);
    return undefined;
  }
}

const time = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const t = performance.now();
  const r = await fn();
  (timings[label] ??= []).push(Math.round(performance.now() - t));
  return r;
};

const identitySigner = (acct: DedicatedAccount): IdentitySigner => async (address, payload) =>
  signMessage({ chainId: CHAIN_ID, signer: address, data: payload, classicalKey: acct.classical, pqKey: acct.pq });

const env = (): ClientEnv => ({ api: new ApiClient({ baseUrl: API, cookieJar: {}, origin: ORIGIN }), origin: ORIGIN, rest: REST });

async function ensureFunded(funder: DedicatedAccount, a: DedicatedAccount, min: bigint) {
  const bal = await balance(REST, a.address);
  if (bal >= min) return;
  const res = await sendTokens(REST, funder, a.address, min * 2n - bal);
  await waitForCommit(REST, res.txhash);
}

async function ensureRegistered(a: DedicatedAccount, kem: boolean): Promise<string[]> {
  const txs: string[] = [];
  const pq = await pqStatus(REST, a.address);
  if (!pq.registered) {
    const r = await registerPqKey(REST, a);
    await waitForCommit(REST, r.txhash);
    txs.push(r.txhash);
  }
  if (kem) {
    const k = await kemStatus(REST, a.address);
    const cur = a.sealKeys.get(a.currentSealIndex);
    if (!k.registered || !k.publicKey || !cur || toHex(k.publicKey) !== toHex(cur.mlkemPublicKey)) {
      const r = await time("kem-registration", () => registerKemKey(REST, a));
      await waitForCommit(REST, r.txhash);
      txs.push(r.txhash);
    }
  }
  return txs;
}

const pdfBytes = (title: string) =>
  new TextEncoder().encode(`%PDF-1.4\n% Unveil public sample: ${title}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`);

function sampleForm(title: string, extra: string): DisclosureForm {
  return {
    title,
    summary: "Synthetic, public sample disclosure created for the Unveil Diana testnet demonstration. It contains no confidential research.",
    details: `A duty-cycled ultrasonic clamp-on flow sensor that pulses its transducer at 2 Hz and integrates time-of-flight differences over 30 cycles. ${extra}`,
    stage: "prototype",
    applications: "Water utilities and building management.",
    priorArt: "Continuous-wave transit-time meters.",
    references: [],
    contributors: [{ id: randomUuid(), name: "Synthetic Researcher", affiliation: "Unveil Test Lab", contribution: "Design and prototype", email: "", accountAddress: "" }],
    fundingStatus: "none",
    funding: [],
    publicDisclosureStatus: "planned",
    publicDisclosures: [{ id: randomUuid(), date: "2027-03", kind: "conference", venue: "Synthetic sensors workshop", notes: "" }],
    relatedMaterial: "",
    otherFields: {},
    consent: { recipientsReviewed: true, policyRead: true, authorityToShare: true },
  };
}

async function main() {
  const funder = load("funder");
  const names = ["researcher", "reviewer", "outsider", "reviewer2"] as const;
  const ded = Object.fromEntries(names.map((n) => [n, load(n)])) as Record<(typeof names)[number], DedicatedAccount>;
  const ids = Object.fromEntries(names.map((n) => [n, load(`${n}-id`)])) as Record<(typeof names)[number], DedicatedAccount>;

  const funderState = await accountState(REST, funder.address);
  if (!funderState.exists) throw new Error(`fund ${funder.address} first`);
  await ensureRegistered(funder, false);

  await step("L1.0", "Fund and register PQ keys for test accounts", "ML-DSA-87 on all, ML-KEM-1024 on dedicated accounts", async () => {
    const txs: string[] = [];
    for (const n of names) {
      await ensureFunded(funder, ded[n], 2_000_000n);
      await ensureFunded(funder, ids[n], 300_000n);
      txs.push(...(await ensureRegistered(ids[n], false)), ...(await ensureRegistered(ded[n], true)));
    }
    return { observed: `${txs.length} registration transactions`, pass: true, tx: txs };
  });

  const envs = Object.fromEntries(names.map((n) => [n, env()])) as Record<(typeof names)[number], ClientEnv>;
  const links: Record<string, string> = {};
  for (const n of names) {
    await step(`L1.${n}`, `Sign in and link ${n}`, "hybrid sign-in, dual-signed link anchored, card verified", async () => {
      const s = await time("sign-in", () => signIn(envs[n], ids[n].address, identitySigner(ids[n])));
      let link = s.link;
      const tx: string[] = [];
      if (!link || link.status !== "active") {
        const op = await time("link-anchor", () => linkAccount(envs[n], ids[n].address, identitySigner(ids[n]), ded[n]));
        if (op.txHash) tx.push(op.txHash);
        if (op.state !== "finalized") return { observed: `link ${op.state} ${op.lastError ?? ""}`, pass: false, tx };
        link = (await envs[n].api.get<{ link: typeof link }>("/auth/session")).link;
      }
      await publishCard(envs[n], ded[n]);
      links[n] = link?.id as string;
      return { observed: `link ${link?.status}, card published`, pass: link?.status === "active", tx };
    });
  }

  await step("L1.classical", "Classical-only sign-in is refused", "422 SIGNATURE_INVALID", async () => {
    const e = env();
    const ch = await e.api.post<{ challengeId: string; payload: string }>("/auth/challenges", { address: ids.outsider.address, purpose: "sign-in" });
    const sig = signMessage({ chainId: CHAIN_ID, signer: ids.outsider.address, data: ch.payload, classicalKey: ids.outsider.classical });
    try {
      await e.api.post("/auth/sessions", { challengeId: ch.challengeId, signature: sig });
      return { observed: "accepted", pass: false };
    } catch (err) {
      return { observed: (err as ClientApiError).code, pass: (err as ClientApiError).code === "SIGNATURE_INVALID" };
    }
  });

  await step("L1.replay", "Replayed sign-in challenge is refused", "422 CHALLENGE_INVALID", async () => {
    const e = env();
    const ch = await e.api.post<{ challengeId: string; payload: string }>("/auth/challenges", { address: ids.outsider.address, purpose: "sign-in" });
    const sig = await identitySigner(ids.outsider)(ids.outsider.address, ch.payload);
    await e.api.post("/auth/sessions", { challengeId: ch.challengeId, signature: sig });
    try {
      await e.api.post("/auth/sessions", { challengeId: ch.challengeId, signature: sig });
      return { observed: "replay accepted", pass: false };
    } catch (err) {
      return { observed: (err as ClientApiError).code, pass: (err as ClientApiError).code === "CHALLENGE_INVALID" };
    }
  });

  const office = await step("L1.office", "Reviewer creates a test research office", "root and genesis roster anchored", async () => {
    const r = await createOffice(envs.reviewer, ded.reviewer, {
      publicName: `Unveil Test Research Office ${new Date().toISOString().slice(0, 16)}`,
      slug: `test-office-${Date.now().toString(36)}`,
      publicContactUrl: "https://github.com/winsznx/unveil",
      instructions: "Test office for the Diana demonstration. Use public or synthetic material only.",
      linkId: links.reviewer as string,
      qorexAddress: ids.reviewer.address,
      displayName: "Test intake reviewer",
    });
    return { observed: `root ${r.root.state}, roster ${r.roster.state}`, pass: r.root.state === "finalized" && r.roster.state === "finalized", tx: [r.root.txHash, r.roster.txHash].filter(Boolean) as string[], value: r.officeId };
  });
  if (!office) return finish();

  await step("L4.invite", "Invite reviewer2, accept, publish roster", "roster sequence 2 anchored", async () => {
    const inv = await inviteMember(envs.reviewer, ded.reviewer, links.reviewer as string, office, ids.reviewer2.address, "reviewer");
    const mine = await envs.reviewer2.api.get<{ items: { id: string; officeId: string; role: "reviewer" }[] }>("/me/invitations");
    const invite = mine.items.find((i) => i.id === inv.id);
    if (!invite) return { observed: "invitation not visible to invitee", pass: false };
    await acceptInvite(envs.reviewer2, ded.reviewer2, links.reviewer2 as string, invite);
    const me = await envs.reviewer2.api.get<{ cards: { cardDigest: string; status: string; accountLinkId: string }[] }>("/accounts/me");
    const card = me.cards.find((c) => c.status === "current" && c.accountLinkId === links.reviewer2);
    const op = await publishRoster(envs.reviewer, ded.reviewer, links.reviewer as string, office, ({ roster }) => ({
      members: [...roster.members, { linkId: links.reviewer2 as string, address: ded.reviewer2.address, qorexAddress: ids.reviewer2.address, roles: ["reviewer"], cardDigest: card?.cardDigest as string, displayName: "Second reviewer" }],
    }));
    return { observed: `roster ${op.state}`, pass: op.state === "finalized", tx: [op.txHash as string] };
  });

  const recipients = await envs.researcher.api.get<RecipientsView>(`/offices/${office}/recipients`);
  const shell = await envs.researcher.api.post<{ id: string }>("/disclosures", { officeId: office });
  const intakeIds = recipients.recipients.filter((r) => r.roles.some((x) => recipients.policy.intakeRoles.includes(x as never))).map((r) => r.linkId);

  const v1 = await step("L2.submit", "Researcher seals and submits V1", "submission anchored, version 1 awaiting review", async () => {
    const r = await time("submit-v1", () =>
      submitVersion(envs.researcher, ded.researcher, links.researcher as string, {
        disclosureId: shell.id,
        form: sampleForm("Duty-cycled ultrasonic flow sensor", "Version 1."),
        files: [{ name: "flow-sensor-design.pdf", bytes: pdfBytes("design v1") }],
        recipientLinkIds: [links.researcher as string, ...intakeIds],
        expectedLatestDigest: null,
        rosterDigest: recipients.rosterDigest,
        policyDigest: recipients.policyDigest,
      }),
    );
    return { observed: `operation ${r.operation.state}, digest ${r.versionDigest.slice(0, 12)}`, pass: r.operation.state === "finalized", tx: [r.operation.txHash as string], value: r };
  });
  if (!v1) return finish();

  await step("L2.ciphertext", "Server holds only ciphertext", "stored object is a QoreSeal envelope, not the package", async () => {
    const d = await envs.researcher.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const v = d.versions[0];
    const bytes = await envs.researcher.api.get<Uint8Array>(`/objects/${v?.myAccess.originalObjectId}/content`);
    const text = new TextDecoder("latin1").decode(bytes);
    const leaks = ["Duty-cycled", "flow-sensor-design", "%PDF", "Synthetic Researcher"].filter((c) => text.includes(c));
    return { observed: leaks.length ? `plaintext found: ${leaks.join(",")}` : `${bytes.length} bytes, no canary found`, pass: leaks.length === 0 };
  });

  await step("L2.outsider", "Outsider cannot read metadata or decrypt", "404 from API and open failure with outsider keys", async () => {
    let apiDenied = false;
    try {
      await envs.outsider.api.get(`/disclosures/${shell.id}`);
    } catch (err) {
      apiDenied = (err as ClientApiError).status === 404;
    }
    const d = await envs.reviewer.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const v = d.versions[0];
    if (!v) return { observed: "no version", pass: false };
    const env1 = await envs.reviewer.api.get<Uint8Array>(`/objects/${v.myAccess.originalObjectId}/content`);
    let decryptDenied = false;
    try {
      openDisclosure(env1, [ded.outsider.sealKeys.get(0) ?? generateSealKeys()], { officeId: d.officeId, disclosureId: d.id, version: 1, versionDigest: v.versionDigest });
    } catch (err) {
      decryptDenied = err instanceof OpenFailedError;
    }
    return { observed: `api ${apiDenied ? "404" : "allowed"}, decrypt ${decryptDenied ? "failed" : "succeeded"}`, pass: apiDenied && decryptDenied };
  });

  let detail = await envs.reviewer.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
  const ackV1 = await step("L3.ack1", "Reviewer opens V1 and acknowledges it", "integrity verified, acknowledgement anchored", async () => {
    const v = detail.versions[0];
    if (!v) return { observed: "no version", pass: false };
    const opened = await time("open", () => openVersion(envs.reviewer, detail, v, [...ded.reviewer.sealKeys.values()]));
    const op = await time("ack", () => acknowledge(envs.reviewer, ded.reviewer, links.reviewer as string, detail, v, opened));
    return { observed: `opened ${opened.opened.manifest.files.length} file(s), ack ${op.state}`, pass: op.state === "finalized", tx: [op.txHash as string], value: v.id };
  });

  await step("L3.feedback", "Reviewer requests a revision with encrypted feedback", "researcher decrypts the request", async () => {
    detail = await envs.reviewer.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const v = detail.versions[0];
    if (!v) return { observed: "no version", pass: false };
    const rcpts = await envs.reviewer.api.get<RecipientsView>(`/offices/${office}/recipients`);
    const researcherCard = await envs.reviewer.api.get<{ card: never }>(`/accounts/cards/${ded.researcher.address}`);
    const reviewerSelf = rcpts.recipients.find((r) => r.linkId === links.reviewer);
    await sendFeedback(envs.reviewer, ded.reviewer, links.reviewer as string, detail, v, "revision_request", "Please add the transducer timing diagram as a separate file.", [
      { linkId: links.researcher as string, address: ded.researcher.address, card: researcherCard.card },
      { linkId: links.reviewer as string, address: ded.reviewer.address, card: reviewerSelf?.card as never },
    ]);
    const mine = await envs.researcher.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const mv = mine.versions[0];
    const f = mv?.feedback[0];
    if (!mv || !f) return { observed: "feedback not visible", pass: false };
    const body = await readFeedback(envs.researcher, mine, mv, f, [...ded.researcher.sealKeys.values()]);
    return { observed: `state ${mine.workflowState}, text length ${body.text.length}`, pass: mine.workflowState === "revision_requested" && body.type === "revision_request" };
  });

  const v2 = await step("L3.submit2", "Researcher submits V2 with a changed field and file", "V2 anchored; V1 receipt historic; V2 unacknowledged", async () => {
    const r = await submitVersion(envs.researcher, ded.researcher, links.researcher as string, {
      disclosureId: shell.id,
      form: sampleForm("Duty-cycled ultrasonic flow sensor", "Version 2 adds the transducer timing diagram."),
      files: [
        { name: "flow-sensor-design.pdf", bytes: pdfBytes("design v2") },
        { name: "timing-diagram.txt", bytes: new TextEncoder().encode("t0 pulse, t1 receive upstream, t2 receive downstream\n") },
      ],
      recipientLinkIds: [links.researcher as string, ...intakeIds],
      expectedLatestDigest: v1.versionDigest,
      rosterDigest: (await envs.researcher.api.get<RecipientsView>(`/offices/${office}/recipients`)).rosterDigest,
      policyDigest: recipients.policyDigest,
    });
    const d = await envs.researcher.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const ack1 = d.versions[0]?.acknowledgements[0]?.state;
    const v2ack = d.versions[1]?.acknowledgements.length ?? -1;
    return {
      observed: `V2 ${r.operation.state}; V1 ack ${ack1}; V2 acks ${v2ack}; state ${d.workflowState}`,
      pass: r.operation.state === "finalized" && ack1 === "confirmed_historic" && v2ack === 0 && d.workflowState === "awaiting_review",
      tx: [r.operation.txHash as string],
      value: r,
    };
  });

  await step("L3.stale", "Acknowledging V1 after V2 is refused", "409 STALE", async () => {
    const d = await envs.reviewer.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const v = d.versions[0];
    if (!v) return { observed: "no version", pass: false };
    try {
      const opened = await openVersion(envs.reviewer, d, v, [...ded.reviewer.sealKeys.values()]);
      await acknowledge(envs.reviewer, ded.reviewer, links.reviewer as string, d, v, opened);
      return { observed: "accepted", pass: false };
    } catch (err) {
      return { observed: (err as ClientApiError).code ?? (err as Error).message, pass: (err as ClientApiError).code === "STALE" };
    }
  });

  const grantOk = await step("L4.grant", "Assign reviewer2 and grant V2 through a re-sealed envelope", "reviewer2 opens V2 via anchored grant and acknowledges", async () => {
    let d = await envs.reviewer.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    d = await assignReviewer(envs.reviewer, ded.reviewer, links.reviewer as string, d, links.reviewer2 as string);
    const v = d.versions.find((x) => x.isLatest);
    if (!v) return { observed: "no latest", pass: false };
    const opened = await openVersion(envs.reviewer, d, v, [...ded.reviewer.sealKeys.values()]);
    const card = await envs.reviewer.api.get<{ card: never }>(`/accounts/cards/${ded.reviewer2.address}`);
    const g = await grantAccess(envs.reviewer, ded.reviewer, links.reviewer as string, d, v, opened, { linkId: links.reviewer2 as string, address: ded.reviewer2.address, card: card.card });
    const d2 = await envs.reviewer2.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const v2v = d2.versions.find((x) => x.isLatest);
    if (!v2v) return { observed: "reviewer2 cannot see version", pass: false };
    const o2 = await openVersion(envs.reviewer2, d2, v2v, [...ded.reviewer2.sealKeys.values()]);
    const ack = await acknowledge(envs.reviewer2, ded.reviewer2, links.reviewer2 as string, d2, v2v, o2);
    return {
      observed: `grant ${g.state}, reviewer2 opened ${o2.opened.manifest.files.length} files via grant, ack ${ack.state}`,
      pass: g.state === "finalized" && ack.state === "finalized" && o2.grantId !== null,
      tx: [g.txHash as string, ack.txHash as string],
      value: true,
    };
  });

  await step("L5.receipts", "Export receipts and verify independently", "V1 and V2 receipts valid against chain; tampered and mismatched fail", async () => {
    const d = await envs.researcher.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const [ver1, ver2] = d.versions;
    if (!ver1 || !ver2) return { observed: "missing versions", pass: false };
    const r1 = await fetchReceipt(envs.researcher, ver1.id);
    const r2 = await fetchReceipt(envs.researcher, ver2.id);
    writeFileSync(new URL("receipt-v1.json", KEYS), JSON.stringify(r1, null, 2));
    writeFileSync(new URL("receipt-v2.json", KEYS), JSON.stringify(r2, null, 2));
    writeFileSync(new URL("package-v1.zip", KEYS), v1.packageBytes);
    if (v2) writeFileSync(new URL("package-v2.zip", KEYS), v2.packageBytes);
    const res1 = await time("verify", () => verifyReceipt({ receiptText: JSON.stringify(r1), packageBytes: v1.packageBytes, rest: REST, secondaryRest: DEFAULT_SECONDARY_REST }));
    const res2 = await time("verify", () => verifyReceipt({ receiptText: JSON.stringify(r2), packageBytes: v2?.packageBytes, rest: REST, secondaryRest: DEFAULT_SECONDARY_REST }));
    const wrong = await verifyReceipt({ receiptText: JSON.stringify(r1), packageBytes: v2?.packageBytes, rest: REST });
    const tampered = JSON.parse(JSON.stringify(r2));
    tampered.versionDigest = r1.versionDigest;
    const tam = await verifyReceipt({ receiptText: JSON.stringify(tampered), rest: REST });
    const observed = `v1 ${res1.overall}/${res1.contentMatch}, v2 ${res2.overall}/${res2.contentMatch}, v1-with-v2-package ${wrong.overall}/${wrong.contentMatch}, tampered ${tam.overall}`;
    if (res1.overall !== "valid" || res2.overall !== "valid") console.log(JSON.stringify({ res1: res1.messages, res2: res2.messages }, null, 2));
    return { observed, pass: res1.overall === "valid" && res2.overall === "valid" && wrong.contentMatch === "invalid" && tam.overall === "invalid" };
  });

  await step("L5.rotate", "Researcher rotates the KEM key; V1 still opens with the old key", "new registration; old version opens from keyring", async () => {
    const next = ded.researcher.currentSealIndex + 1;
    const rotated = withSealIndex(ded.researcher, next);
    const r = await registerKemKey(REST, rotated);
    await waitForCommit(REST, r.txhash);
    saveSealIndexes("researcher", [...rotated.sealKeys.keys()]);
    await publishCard(envs.researcher, rotated);
    const d = await envs.researcher.api.get<DisclosureDetail>(`/disclosures/${shell.id}`);
    const ver1 = d.versions[0];
    if (!ver1) return { observed: "missing", pass: false };
    const opened = await openVersion(envs.researcher, d, ver1, [...rotated.sealKeys.values()]);
    const k = await kemStatus(REST, rotated.address);
    const current = rotated.sealKeys.get(next);
    return {
      observed: `rotated to index ${next}, registry ${k.publicKey && current && sha3Hex(k.publicKey) === sha3Hex(current.mlkemPublicKey) ? "matches" : "differs"}, V1 opened ${opened.opened.versionDigest === ver1.versionDigest}`,
      pass: opened.opened.versionDigest === ver1.versionDigest,
      tx: [r.txhash],
    };
  });

  if (grantOk !== undefined) {
    await step("L4.revoke", "Remove reviewer2; future downloads refused", "roster anchored, API refuses reviewer2", async () => {
      const op = await publishRoster(envs.reviewer, ded.reviewer, links.reviewer as string, office, ({ roster }) => ({ members: roster.members.filter((m) => m.linkId !== links.reviewer2) }));
      let denied = false;
      try {
        await envs.reviewer2.api.get(`/disclosures/${shell.id}`);
      } catch (err) {
        denied = (err as ClientApiError).status === 404;
      }
      return { observed: `roster ${op.state}, reviewer2 ${denied ? "denied" : "still allowed"}`, pass: op.state === "finalized" && denied, tx: [op.txHash as string] };
    });
  }

  finish();
}

function finish() {
  const passed = cases.filter((c) => c.pass).length;
  const evidence = {
    generatedAt: new Date().toISOString(),
    chainId: CHAIN_ID,
    rest: REST,
    origin: ORIGIN,
    sdk: { qoreseal: "0.1.0", qoresign: "0.2.0" },
    passed,
    total: cases.length,
    cases,
    timingsMs: timings,
  };
  writeFileSync(EVIDENCE, JSON.stringify(evidence, null, 2));
  console.log(`\n${passed}/${cases.length} live cases passed. Evidence written to internal/live/evidence.json`);
  process.exitCode = passed === cases.length ? 0 : 1;
}

await main();
