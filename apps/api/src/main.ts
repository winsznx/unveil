import { loadConfig } from "./config.ts";
import { createContext } from "./context.ts";
import { buildServer } from "./server.ts";

const config = loadConfig();
const ctx = createContext(config);
const app = await buildServer(ctx);
await app.listen({ host: "0.0.0.0", port: config.API_PORT });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await app.close();
    await ctx.pool.end();
    process.exit(0);
  });
}
