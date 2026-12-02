"use client";

import { use } from "react";
import { DisclosureWorkspace } from "@/components/disclosure/DisclosureWorkspace";

export default function DisclosurePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <DisclosureWorkspace disclosureId={id} />;
}
