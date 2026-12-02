"use client";

import { Archive, BadgeCheck, Download, FilePenLine, FileText, KeyRound, LockOpen, MessageSquare, RefreshCw, Share2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import {
  acknowledge,
  assignReviewer,
  fetchReceipt,
  grantAccess,
  openVersion,
  readFeedback,
  sendFeedback,
  setStatus as setDisclosureStatus,
  type DisclosureDetail,
  type OpenedVersion,
  type RecipientsView,
  type VersionView,
} from "@unveil/client";
import type { FeedbackBody } from "@unveil/crypto";
import type { RecipientCardJson } from "@unveil/shared";
import { UnlockGate } from "@/components/app/UnlockGate";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { Select } from "@/components/ui/Select";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/Textarea";
import { TxLink } from "@/components/ui/TxLink";
import { disclosureExport, disclosurePdf } from "@/lib/exports";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";
import { EVENT_LABEL, fmtTime, short, workflowStatus } from "@/lib/status";
import { downloadBytes, downloadText } from "@/lib/vault-store";
import { OpenedView } from "./OpenedView";

function versionStatus(v: VersionView) {
  if (v.acknowledgements.some((a) => a.state === "confirmed_current")) return <StatusBadge status="acknowledged" label={`Version ${v.versionNo} acknowledged`} />;
  if (v.acknowledgements.some((a) => a.state === "confirmed_historic")) return <StatusBadge status="historic" label="Acknowledged as an earlier version" />;
  if (!v.isLatest) return <StatusBadge status="historic" label="Earlier version, not acknowledged" />;
  return <StatusBadge status="awaiting" label="This version has not been acknowledged." />;
}

export function DisclosureWorkspace({ disclosureId, initialVersion }: { disclosureId: string; initialVersion?: number }) {
  const { env, account, session } = useApp();
  const uid = useId();
  const detail = useLoad<DisclosureDetail>(() => env.api.get(`/disclosures/${disclosureId}`), [env, disclosureId]);
  const d = detail.data;
  const [selectedNo, setSelectedNo] = useState<number | null>(initialVersion ?? null);
  const [opened, setOpened] = useState<Record<number, OpenedVersion>>({});
  const [feedbackText, setFeedbackText] = useState<Record<string, FeedbackBody>>({});
  const [ackOpen, setAckOpen] = useState(false);
  const [compose, setCompose] = useState<{ type: "comment" | "revision_request"; text: string } | null>(null);
  const [grantTo, setGrantTo] = useState("");
  const [assignTo, setAssignTo] = useState("");
  const act = useAction();
  const linkId = session?.link?.id;
  const officeRole = !!d && (d.myRoles.includes("admin") || d.myRoles.includes("intake"));
  const reviewerCapable = !!d && (officeRole || (d.myRoles.includes("reviewer") && d.assigned));
  const recipients = useLoad<RecipientsView>(d && d.myRoles.length > 0 ? () => env.api.get(`/offices/${d.officeId}/recipients`) : null, [d?.officeId, d?.myRoles.length]);
  const members = useLoad<{ roster: { members: { linkId: string; address: string; roles: string[]; displayName: string }[] } }>(
    d && officeRole ? () => env.api.get(`/offices/${d.officeId}/members`) : null,
    [d?.officeId, officeRole],
  );

  const v = useMemo(() => {
    if (!d) return undefined;
    return d.versions.find((x) => x.versionNo === selectedNo) ?? d.versions.find((x) => x.isLatest) ?? d.versions[d.versions.length - 1];
  }, [d, selectedNo]);

  if (detail.loading && !d) return <LoadingBlock label="Loading disclosure" />;
  if (detail.error) return <Alert tone="danger" title="Could not load this disclosure.">{detail.error}</Alert>;
  if (!d) return null;
  const o = v ? opened[v.versionNo] : undefined;
  const canOpen = !!v && (!!v.myAccess.originalObjectId || v.myAccess.grants.length > 0);
  const keyring = account ? [...account.sealKeys.values()] : [];

  async function feedbackRecipients(): Promise<{ linkId: string; address: string; card: RecipientCardJson }[]> {
    if (!d) return [];
    const author = await env.api.get<{ card: RecipientCardJson }>(`/accounts/cards/${d.authorAddress}`);
    const list = [{ linkId: d.authorLinkId, address: d.authorAddress, card: author.card }];
    for (const r of recipients.data?.recipients ?? []) if (r.card && r.linkId !== d.authorLinkId) list.push({ linkId: r.linkId, address: r.address, card: r.card });
    if (account && linkId && !list.some((x) => x.linkId === linkId)) {
      const mine = await env.api.get<{ card: RecipientCardJson }>(`/accounts/cards/${account.address}`);
      list.push({ linkId, address: account.address, card: mine.card });
    }
    return list;
  }

  const latest = d.versions.find((x) => x.isLatest);
  const myCurrentAck = latest?.acknowledgements.find((a) => a.state === "confirmed_current");
  const reviewers = members.data?.roster.members.filter((m) => m.roles.includes("reviewer") && !d.assignments.some((a) => a.reviewerLinkId === m.linkId && a.state === "active")) ?? [];
  const grantable = (members.data?.roster.members ?? []).filter((m) => v && !v.recipients.some((r) => r.linkId === m.linkId) && !v.grants.some((g) => g.recipientLinkId === m.linkId && g.state === "active"));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-sm text-muted">{d.opaqueReference}</p>
          <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">{o ? o.opened.manifest.form.title : "Confidential invention disclosure"}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={workflowStatus(d.workflowState)} />
            <Badge tone="warning">{d.officeName}, test office</Badge>
            {latest && <Badge>Latest: version {latest.versionNo}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {d.isAuthor && latest && d.workflowState !== "withdrawn" && d.workflowState !== "closed" && (
            <Link href={`/app/disclosures/${d.id}/revise`} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">
              <FilePenLine aria-hidden className="size-4" /> Prepare revision
            </Link>
          )}
          <Button variant="secondary" icon={<RefreshCw aria-hidden />} onClick={() => void detail.reload()}>Refresh</Button>
        </div>
      </div>

      {latest && (
        <Alert tone={myCurrentAck ? "success" : "info"} title={myCurrentAck ? `Version ${latest.versionNo} acknowledged by an authorized reviewer.` : `Version ${latest.versionNo} submitted. Awaiting institutional acknowledgement.`}>
          {d.versions.length > 1 && <p>Each version is a separate submission. Earlier acknowledgements do not cover later versions.</p>}
        </Alert>
      )}
      {d.versions.length === 0 && <EmptyState title="No version submitted yet." description="This disclosure shell has no confirmed version." />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {v && (
            <Card
              title={`Version ${v.versionNo}${v.isLatest ? " (latest)" : ""}`}
              titleAs="h2"
              actions={versionStatus(v)}
              description={!v.isLatest ? "This is an earlier version." : undefined}
            >
              {!o && canOpen && (
                <UnlockGate reason={`Unlock to open version ${v.versionNo}.`}>
                  <Button
                    icon={<LockOpen aria-hidden />}
                    loading={act.busy}
                    loadingLabel={`Decrypting version ${v.versionNo} on this device`}
                    onClick={() =>
                      void act.run(async (p) => {
                        p(`Decrypting version ${v.versionNo} on this device.`);
                        const res = await openVersion(env, d, v, keyring);
                        setOpened((s) => ({ ...s, [v.versionNo]: res }));
                        p("");
                      })
                    }
                  >
                    Open version {v.versionNo}
                  </Button>
                </UnlockGate>
              )}
              {!o && !canOpen && (
                <Alert tone="warning" title="You do not have an encryption grant for this version.">
                  Request access from an authorized recipient. Office roles do not grant decryption by themselves.
                </Alert>
              )}
              {o && <OpenedView opened={o.opened} />}
              <LiveRegion message={act.status} visible />
              {act.error && <Alert tone="danger" title={act.error.includes("integrity") ? "This version failed its integrity check. Do not rely on it." : "The action did not complete."}>{act.error}</Alert>}

              <div className="mt-6 flex flex-wrap gap-2">
                {reviewerCapable && !d.isAuthor && v.isLatest && !v.acknowledgements.some((a) => a.reviewerAddress === account?.address && a.state === "confirmed_current") && (
                  <Button icon={<BadgeCheck aria-hidden />} disabled={!o} onClick={() => setAckOpen(true)} title={!o ? "Open and verify this version first" : undefined}>
                    Acknowledge version {v.versionNo}
                  </Button>
                )}
                {o && (
                  <>
                    <Button
                      variant="secondary"
                      icon={<FileText aria-hidden />}
                      onClick={() => void act.run(async () => downloadBytes(`unveil-${d.opaqueReference}-v${v.versionNo}.pdf`, await disclosurePdf(d, v, o.opened), "application/pdf"))}
                    >
                      Download disclosure PDF
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<Download aria-hidden />}
                      onClick={() =>
                        void act.run(async () => {
                          const receipt = await fetchReceipt(env, v.id).catch(() => null);
                          const pdf = await disclosurePdf(d, v, o.opened);
                          downloadBytes(`unveil-${d.opaqueReference}-v${v.versionNo}-export.zip`, disclosureExport(d, v, o.opened, receipt, pdf), "application/zip");
                        })
                      }
                    >
                      Download disclosure package
                    </Button>
                  </>
                )}
                <Button
                  variant="secondary"
                  icon={<Download aria-hidden />}
                  onClick={() => void act.run(async () => downloadText(`unveil-${d.opaqueReference}-v${v.versionNo}-receipt.json`, JSON.stringify(await fetchReceipt(env, v.id), null, 2)))}
                >
                  Download receipt
                </Button>
              </div>
              {o && <p className="mt-2 text-xs text-muted">This export may contain confidential research. Store it securely.</p>}
            </Card>
          )}

          {v && (
            <Card title="Review feedback" titleAs="h2" description="Comments and revision requests are encrypted to the researcher and authorized participants.">
              {v.feedback.length === 0 && <p className="text-sm text-muted">No feedback on this version.</p>}
              <ul className="space-y-3">
                {v.feedback.map((f) => (
                  <li key={f.id} className="rounded-lg border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={f.type === "revision_request" ? "warning" : "neutral"}>{f.type === "revision_request" ? "Revision requested" : "Comment"}</Badge>
                      <span className="text-xs text-muted">{fmtTime(f.createdAt)} by {short(f.authorAddress)}</span>
                    </div>
                    {feedbackText[f.id] ? (
                      <p className="mt-2 whitespace-pre-wrap text-sm">{feedbackText[f.id]?.text}</p>
                    ) : f.objectId ? (
                      account && (
                        <Button size="sm" variant="ghost" className="mt-2" onClick={() => void act.run(async () => { const body = await readFeedback(env, d, v, f, keyring); setFeedbackText((s) => ({ ...s, [f.id]: body })); })}>
                          Decrypt feedback
                        </Button>
                      )
                    ) : (
                      <p className="mt-2 text-sm text-muted">Not encrypted to you.</p>
                    )}
                  </li>
                ))}
              </ul>
              {account && (d.isAuthor || reviewerCapable) && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {reviewerCapable && (
                    <Button variant="secondary" icon={<FilePenLine aria-hidden />} onClick={() => setCompose({ type: "revision_request", text: "" })}>
                      Request a revision
                    </Button>
                  )}
                  <Button variant="ghost" icon={<MessageSquare aria-hidden />} onClick={() => setCompose({ type: "comment", text: "" })}>
                    Add encrypted comment
                  </Button>
                </div>
              )}
            </Card>
          )}

          <Card title="History" titleAs="h2">
            <ol className="space-y-3">
              {d.events.map((e) => (
                <li key={e.seq} className="flex gap-3 text-sm">
                  <span className="w-6 shrink-0 tabular-nums text-muted">{e.seq}</span>
                  <div>
                    <p className="font-medium">{EVENT_LABEL[e.type] ?? e.type}{e.versionId ? `, version ${d.versions.find((x) => x.id === e.versionId)?.versionNo ?? ""}` : ""}</p>
                    <p className="text-xs text-muted tabular-nums">{fmtTime(e.createdAt)}{e.actorAddress ? ` · ${short(e.actorAddress)}` : ""}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card title="Versions" titleAs="h2" padding="md">
            <ul className="space-y-2">
              {[...d.versions].reverse().map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedNo(x.versionNo)}
                    aria-current={x.versionNo === v?.versionNo ? "true" : undefined}
                    className={`w-full rounded-lg border p-3 text-left ${x.versionNo === v?.versionNo ? "border-primary bg-primary-soft" : "border-line hover:bg-sunken"}`}
                  >
                    <span className="block text-sm font-semibold tabular-nums">Version {x.versionNo}{x.isLatest ? " · latest" : ""}</span>
                    <span className="block text-xs text-muted tabular-nums">{fmtTime(x.submittedAt)}</span>
                    <span className="mt-1 block">{versionStatus(x)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {v && (
            <Card title="Evidence" titleAs="h2" padding="md">
              <dl className="space-y-3 text-xs">
                <div><dt className="text-muted">Version digest</dt><dd className="break-all font-mono">{v.versionDigest}</dd></div>
                {v.parentDigest && <div><dt className="text-muted">Previous version digest</dt><dd className="break-all font-mono">{v.parentDigest}</dd></div>}
                <div><dt className="text-muted">Envelope hash</dt><dd className="break-all font-mono">{v.envelopeHash}</dd></div>
                <div>
                  <dt className="text-muted">Submission transaction</dt>
                  <dd>{v.submission.anchor ? <><TxLink hash={v.submission.anchor.txHash} /> <span className="tabular-nums">height {v.submission.anchor.height}</span></> : "Checking chain confirmation."}</dd>
                </div>
                {v.acknowledgements.map((a) => (
                  <div key={a.id}>
                    <dt className="text-muted">Acknowledgement by {short(a.reviewerAddress)} ({a.state === "confirmed_current" ? "current" : a.state === "confirmed_historic" ? "earlier version" : a.state})</dt>
                    <dd>{a.anchor && <TxLink hash={a.anchor.txHash} />}</dd>
                  </div>
                ))}
                <div><dt className="text-muted">Recipients at submission</dt><dd>{v.recipients.map((r) => <span key={r.linkId} className="block font-mono">{short(r.address)} · {r.role}</span>)}</dd></div>
                {v.grants.length > 0 && (
                  <div><dt className="text-muted">Access grants</dt><dd>{v.grants.map((g) => <span key={g.id} className="block font-mono">{short(g.recipientAddress)} · {g.state}</span>)}</dd></div>
                )}
              </dl>
              <Link href="/verify" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary underline">Verify a receipt independently</Link>
            </Card>
          )}
          {officeRole && (
            <Card title="Office actions" titleAs="h2" padding="md">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Field id={`${uid}-assign`} label="Assign a reviewer" help="Assignment does not grant decryption. Grant access separately.">
                    {(c) => <Select {...c} value={assignTo} onChange={(e) => setAssignTo(e.target.value)} placeholder="Select reviewer" options={reviewers.map((m) => ({ value: m.linkId, label: m.displayName || short(m.address) }))} />}
                  </Field>
                  <Button size="sm" variant="secondary" icon={<UserPlus aria-hidden />} disabled={!assignTo || !account} loading={act.busy} onClick={() => void act.run(async () => { await assignReviewer(env, account!, linkId!, d, assignTo); setAssignTo(""); await detail.reload(); })}>
                    Assign
                  </Button>
                </div>
                {v && o && (
                  <div className="space-y-2">
                    <Field id={`${uid}-grant`} label="Grant access to this version" help="This recipient will be able to read these files. Access already obtained cannot be recalled.">
                      {(c) => <Select {...c} value={grantTo} onChange={(e) => setGrantTo(e.target.value)} placeholder="Select member" options={grantable.map((m) => ({ value: m.linkId, label: m.displayName || short(m.address) }))} />}
                    </Field>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Share2 aria-hidden />}
                      disabled={!grantTo || !account}
                      loading={act.busy}
                      onClick={() =>
                        void act.run(async (p) => {
                          const m = grantable.find((x) => x.linkId === grantTo);
                          if (!m) return;
                          const card = await env.api.get<{ card: RecipientCardJson }>(`/accounts/cards/${m.address}`);
                          const op = await grantAccess(env, account!, linkId!, d, v, o, { linkId: m.linkId, address: m.address, card: card.card }, p);
                          if (op.state !== "finalized") throw new Error(`Grant ${op.state}: ${op.lastError ?? "waiting for confirmation"}`);
                          setGrantTo("");
                          await detail.reload();
                        })
                      }
                    >
                      Re-seal and grant
                    </Button>
                  </div>
                )}
                {v && v.grants.filter((g) => g.state === "active").map((g) => (
                  <Button key={g.id} size="sm" variant="ghost" onClick={() => void act.run(async () => { await env.api.post(`/grants/${g.id}/revoke`); await detail.reload(); })}>
                    Remove future access for {short(g.recipientAddress)}
                  </Button>
                ))}
                {account && latest && (
                  <Button size="sm" variant="ghost" icon={<Archive aria-hidden />} onClick={() => void act.run(async () => { await setDisclosureStatus(env, account, linkId!, d, d.workflowState === "closed" ? "reopen" : "close"); await detail.reload(); })}>
                    {d.workflowState === "closed" ? "Reopen disclosure" : "Close disclosure"}
                  </Button>
                )}
              </div>
            </Card>
          )}
          {d.isAuthor && account && latest && d.workflowState !== "withdrawn" && (
            <Button variant="ghost" size="sm" onClick={() => void act.run(async () => { if (window.confirm("Withdraw this disclosure? Submitted versions stay in history.")) { await setDisclosureStatus(env, account, linkId!, d, "withdraw"); await detail.reload(); } })}>
              Withdraw disclosure
            </Button>
          )}
          {!account && <p className="flex items-center gap-2 text-xs text-muted"><KeyRound aria-hidden className="size-3.5" />Unlock your key to open versions and sign actions.</p>}
        </aside>
      </div>

      {v && o && (
        <Dialog
          open={ackOpen}
          onClose={() => setAckOpen(false)}
          title={`Acknowledge version ${v.versionNo}?`}
          description="You are confirming receipt of this exact version, not patent ownership or approval of the invention."
          busy={act.busy}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAckOpen(false)}>Cancel</Button>
              <Button
                loading={act.busy}
                loadingLabel="Signing"
                onClick={() =>
                  void act.run(async (p) => {
                    const op = await acknowledge(env, account!, linkId!, d, v, o, p);
                    if (op.state === "finalized") p(`Version ${v.versionNo} acknowledged by an authorized reviewer.`);
                    else if (op.state === "pending") p("Acknowledgement signed. Waiting for chain confirmation.");
                    else throw new Error(`Acknowledgement ${op.state}: ${op.lastError ?? ""}`);
                    setAckOpen(false);
                    await detail.reload();
                  })
                }
              >
                Sign acknowledgement
              </Button>
            </>
          }
        >
          <dl className="space-y-2 text-xs">
            <div><dt className="text-muted">Version digest</dt><dd className="break-all font-mono">{v.versionDigest}</dd></div>
            <div><dt className="text-muted">Opened envelope</dt><dd className="break-all font-mono">{o.envelopeHash}</dd></div>
          </dl>
          {act.error && <Alert tone="danger">{act.error}</Alert>}
        </Dialog>
      )}

      {v && compose && (
        <Dialog
          open
          onClose={() => setCompose(null)}
          title={compose.type === "revision_request" ? "Request a revision" : "Add an encrypted comment"}
          description="Describe the changes you need. Your message is encrypted to the researcher and authorized participants."
          busy={act.busy}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCompose(null)}>Cancel</Button>
              <Button
                loading={act.busy}
                disabled={!compose.text.trim()}
                onClick={() =>
                  void act.run(async () => {
                    await sendFeedback(env, account!, linkId!, d, v, compose.type, compose.text.trim(), await feedbackRecipients());
                    setCompose(null);
                    await detail.reload();
                  })
                }
              >
                Encrypt and send
              </Button>
            </>
          }
        >
          <Field id={`${uid}-fb`} label="Message">
            {(c) => <Textarea {...c} rows={6} maxLength={10000} value={compose.text} onChange={(e) => setCompose({ ...compose, text: e.target.value })} />}
          </Field>
          {act.error && <Alert tone="danger">{act.error}</Alert>}
        </Dialog>
      )}
    </div>
  );
}
