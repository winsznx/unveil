"use client";

import { LockOpen } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { openVersion, type DisclosureDetail } from "@unveil/client";
import { randomUuid, type DisclosureForm } from "@unveil/shared";
import { UnlockGate } from "@/components/app/UnlockGate";
import { DisclosureEditor } from "@/components/disclosure/DisclosureEditor";
import type { EditorFile } from "@/components/disclosure/form-model";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { LoadingBlock } from "@/components/ui/Skeleton";
import { useAction, useLoad } from "@/lib/hooks";
import { useApp } from "@/lib/session";

export default function RevisePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { env, account } = useApp();
  const detail = useLoad<DisclosureDetail>(() => env.api.get(`/disclosures/${id}`), [env, id]);
  const act = useAction();
  const [base, setBase] = useState<{ form: DisclosureForm; files: EditorFile[]; prevFiles: { name: string; sha3: string }[] } | null>(null);
  const d = detail.data;
  const latest = d?.versions.find((v) => v.isLatest);

  return (
    <div className="mx-auto max-w-form space-y-6">
      <Link href={`/app/disclosures/${id}`} className="inline-flex min-h-11 items-center text-sm text-primary underline">Back to disclosure</Link>
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Prepare a revision</h1>
        <p className="text-muted">The previous version is decrypted on this device into a new draft. The submitted version stays unchanged and keeps its own receipt.</p>
      </div>
      {detail.loading && <LoadingBlock label="Loading disclosure" />}
      {detail.error && <Alert tone="danger">{detail.error}</Alert>}
      {d && !d.isAuthor && <Alert tone="warning">Only the researcher who created this disclosure can submit revisions.</Alert>}
      {d && d.isAuthor && latest && !base && (
        <UnlockGate reason="Unlock to decrypt the previous version into a new draft.">
          <Button
            icon={<LockOpen aria-hidden />}
            loading={act.busy}
            loadingLabel={`Decrypting version ${latest.versionNo} on this device`}
            onClick={() =>
              void act.run(async () => {
                const o = await openVersion(env, d, latest, [...(account?.sealKeys.values() ?? [])]);
                const m = o.opened.manifest;
                const { consent: _consent, ...rest } = m.form;
                setBase({
                  form: { ...rest, consent: { recipientsReviewed: false as true, policyRead: false as true, authorityToShare: false as true } },
                  files: m.files.map((f) => ({ id: randomUuid(), name: f.name, bytes: o.opened.files.get(f.id) as Uint8Array })),
                  prevFiles: m.files.map((f) => ({ name: f.name, sha3: f.sha3 })),
                });
              })
            }
          >
            Decrypt version {latest.versionNo} to revise
          </Button>
          {act.error && <Alert tone="danger">{act.error}</Alert>}
        </UnlockGate>
      )}
      {d && latest && base && (
        <UnlockGate reason="Unlock to seal the revision.">
          <DisclosureEditor
            officeId={d.officeId}
            disclosureId={d.id}
            initialForm={base.form}
            initialFiles={base.files}
            expectedLatestDigest={latest.versionDigest}
            versionLabel={latest.versionNo + 1}
            previous={{ form: base.form, files: base.prevFiles }}
          />
        </UnlockGate>
      )}
    </div>
  );
}
