"use client";

import Link from "next/link";
import { use } from "react";
import { DisclosureWorkspace } from "@/components/disclosure/DisclosureWorkspace";

export default function OfficeDisclosurePage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = use(params);
  return (
    <div className="space-y-4">
      <Link href={`/app/office/${org}/inbox`} className="inline-flex min-h-11 items-center text-sm text-primary underline">Back to inbox</Link>
      <DisclosureWorkspace disclosureId={id} />
    </div>
  );
}
