import { supervise } from "./supervise.mjs";

const node = process.execPath;
const env = { API_PORT: process.env.API_PORT ?? "4000", API_INTERNAL_URL: "http://127.0.0.1:4000" };
supervise([
  { name: "api", cmd: node, args: ["--import", "tsx", "src/main.ts"], cwd: "apps/api", env },
  { name: "worker", cmd: node, args: ["--import", "tsx", "src/main.ts"], cwd: "apps/worker", env },
  { name: "web", cmd: node, args: ["node_modules/next/dist/bin/next", "start", "--port", process.env.PORT ?? "3000", "--hostname", "0.0.0.0"], cwd: "apps/web", env },
]);
