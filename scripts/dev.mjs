import { supervise } from "./supervise.mjs";

const node = process.execPath;
supervise([
  { name: "api", cmd: node, args: ["--env-file-if-exists=../../.env", "--import", "tsx", "--watch", "src/main.ts"], cwd: "apps/api" },
  { name: "worker", cmd: node, args: ["--env-file-if-exists=../../.env", "--import", "tsx", "src/main.ts"], cwd: "apps/worker" },
  { name: "web", cmd: "pnpm", args: ["exec", "next", "dev", "--port", "3000"], cwd: "apps/web" },
]);
console.log("Unveil running at http://localhost:3000 (API on 127.0.0.1:4000)");
