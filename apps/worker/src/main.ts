import { loadConfig } from "@unveil/api/config";
import { createContext } from "@unveil/api/context";
import { dueOperations, reconcileOperation } from "@unveil/api/finalize";
import { runHousekeeping } from "./housekeeping.ts";
import { deliverNotifications } from "./notifications.ts";

const ctx = createContext(loadConfig());
let stopping = false;
const log = (level: "info" | "warn" | "error", msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ level, msg, at: new Date().toISOString(), ...extra }));

async function tick() {
  for (const id of await dueOperations(ctx)) {
    const started = Date.now();
    try {
      const op = await reconcileOperation(ctx, id);
      log("info", "operation reconciled", { operationId: id, state: op.state, latencyMs: Date.now() - started, errorCode: op.lastErrorCode });
    } catch (err) {
      log("error", "reconciliation failed", { operationId: id, error: (err as Error).name });
    }
  }
  const delivered = await deliverNotifications(ctx);
  if (delivered > 0) log("info", "notifications delivered", { count: delivered });
}

let lastHousekeeping = 0;
async function loop() {
  while (!stopping) {
    try {
      await tick();
      if (Date.now() - lastHousekeeping > 60_000) {
        await runHousekeeping(ctx, log);
        lastHousekeeping = Date.now();
      }
    } catch (err) {
      log("error", "worker tick failed", { error: (err as Error).message });
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  await ctx.pool.end();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (stopping = true));
log("info", "worker started");
await loop();
