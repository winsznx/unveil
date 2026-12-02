"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { DEFAULT_REST, DEFAULT_SECONDARY_REST } from "@unveil/shared";
import { PublicPage } from "@/components/shell/PublicPage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

type Health = { state: "up" | "down" | "unknown"; detail: string };

async function node(url: string): Promise<Health> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${url}/cosmos/base/tendermint/v1beta1/blocks/latest`, { signal: ctl.signal, cache: "no-store" });
    clearTimeout(t);
    if (!r.ok) return { state: "down", detail: `HTTP ${r.status}` };
    const b = (await r.json()) as { block: { header: { chain_id: string; height: string; time: string } } };
    if (b.block.header.chain_id !== "qorechain-diana") return { state: "down", detail: `Wrong chain ${b.block.header.chain_id}` };
    return { state: "up", detail: `qorechain-diana at height ${b.block.header.height}, block time ${new Date(b.block.header.time).toLocaleTimeString()}` };
  } catch {
    return { state: "unknown", detail: "No answer. Unknown is not the same as down." };
  }
}

async function service(): Promise<Health> {
  try {
    const r = await fetch("/api/v1/health/ready", { cache: "no-store" });
    const b = (await r.json()) as { status: string; database: string; storage: string };
    return { state: r.ok ? "up" : "down", detail: `Service ${b.status}: database ${b.database}, encrypted storage ${b.storage}` };
  } catch {
    return { state: "unknown", detail: "The service did not answer." };
  }
}

const tone = (s: Health["state"]) => (s === "up" ? "success" : s === "down" ? "danger" : "warning");

export default function StatusPage() {
  const [rows, setRows] = useState<Record<string, Health>>({});
  const [checked, setChecked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    const [a, b, c] = await Promise.all([service(), node(DEFAULT_REST), node(DEFAULT_SECONDARY_REST)]);
    setRows({ "Unveil service": a, "Diana primary node": b, "Diana secondary node": c });
    setChecked(new Date().toLocaleString());
    setBusy(false);
  }, []);
  useEffect(() => {
    void run();
  }, [run]);
  return (
    <PublicPage width="form">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">Network status</h1>
            <p className="text-muted">Last checked at {checked ?? "never"}.</p>
          </div>
          <Button variant="secondary" icon={<RefreshCw aria-hidden />} loading={busy} onClick={() => void run()}>Check again</Button>
        </div>
        <Card>
          <ul className="divide-y divide-line" aria-live="polite">
            {Object.entries(rows).map(([name, h]) => (
              <li key={name} className="flex flex-wrap items-center gap-3 py-4">
                <span className="flex-1 font-medium">{name}</span>
                <Badge tone={tone(h.state)}>{h.state === "up" ? "Up" : h.state === "down" ? "Down" : "Unknown"}</Badge>
                <span className="w-full text-sm text-muted">{h.detail}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </PublicPage>
  );
}
