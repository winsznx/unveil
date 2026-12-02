"use client";

import { use } from "react";
import { DisclosureWorkspace } from "@/components/disclosure/DisclosureWorkspace";

export default function VersionPage({ params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = use(params);
  const version = Number.parseInt(n, 10);
  return <DisclosureWorkspace disclosureId={id} initialVersion={Number.isSafeInteger(version) && version > 0 ? version : undefined} />;
}
