"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { createOffice } from "@unveil/client";
import { UnlockGate } from "@/components/app/UnlockGate";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { LiveRegion } from "@/components/ui/LiveRegion";
import { Textarea } from "@/components/ui/Textarea";
import { useAction } from "@/lib/hooks";
import { useApp } from "@/lib/session";

export default function OfficeSetupPage() {
  const { env, account, session } = useApp();
  const router = useRouter();
  const id = useId();
  const act = useAction();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("https://");
  const [display, setDisplay] = useState("");
  const [instructions, setInstructions] = useState("Submit unpublished inventions for confidential review. Use public or synthetic sample material on this testnet demonstration.");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "office";

  return (
    <div className="mx-auto max-w-form space-y-6">
      <div>
        <h1 className="text-[1.875rem] leading-tight font-semibold tracking-[-0.025em]">Set up a research office</h1>
        <p className="text-muted">You become the office's first administrator, intake officer and reviewer. Two Diana transactions anchor the office trust root and its first signed roster.</p>
      </div>
      <Alert tone="warning" title="Test offices are self-attested.">
        Unveil does not verify that an office represents a real institution. Do not use a real institution's name or marks without authorization.
      </Alert>
      {session?.link?.status !== "active" ? (
        <Alert tone="warning" title="Your encryption account is not ready.">Finish account setup first.</Alert>
      ) : (
        <UnlockGate reason="Unlock to sign the office trust root and roster.">
          <Card title="Office details" titleAs="h2">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void act.run(async (p) => {
                  const res = await createOffice(
                    env,
                    account!,
                    { publicName: name.trim(), slug: `${slug}-${Date.now().toString(36).slice(-4)}`, publicContactUrl: contact.trim(), instructions, linkId: session.link!.id, qorexAddress: session.qorexAddress, displayName: display.trim() },
                    p,
                  );
                  if (res.root.state !== "finalized" || res.roster.state !== "finalized") throw new Error("Office transactions are still confirming. Check your overview shortly.");
                  router.push(`/app/office/${res.officeId}/inbox`);
                });
              }}
            >
              <Field id={`${id}-name`} label="Public office name" help="For example: Test Technology Transfer Office. Label it clearly as a test.">
                {(c) => <Input {...c} value={name} minLength={3} maxLength={200} onChange={(e) => setName(e.target.value)} required />}
              </Field>
              <Field id={`${id}-contact`} label="Official contact link" help="An HTTPS page where researchers can confirm this office and its fingerprint.">
                {(c) => <Input {...c} type="url" value={contact} onChange={(e) => setContact(e.target.value)} required pattern="https://.*" />}
              </Field>
              <Field id={`${id}-display`} label="Your display name in the roster" optional>
                {(c) => <Input {...c} value={display} maxLength={120} onChange={(e) => setDisplay(e.target.value)} />}
              </Field>
              <Field id={`${id}-instr`} label="Instructions for researchers">
                {(c) => <Textarea {...c} rows={4} maxLength={5000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />}
              </Field>
              <Button type="submit" icon={<ShieldCheck aria-hidden />} loading={act.busy} loadingLabel="Signing and anchoring">
                Create office
              </Button>
              <LiveRegion message={act.status} visible />
              {act.error && <Alert tone="danger" title="The office was not created.">{act.error}</Alert>}
            </form>
          </Card>
        </UnlockGate>
      )}
    </div>
  );
}
