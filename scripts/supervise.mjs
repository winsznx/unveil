import { spawn } from "node:child_process";

/**
 * Runs web, API and worker as one unit: if any exits, all stop, so the
 * platform restarts a consistent set instead of a half-running service.
 */
export function supervise(processes) {
  const children = processes.map(({ name, cmd, args, cwd, env }) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const prefix = (stream, target) =>
      stream.on("data", (chunk) => {
        for (const line of chunk.toString().split("\n")) if (line.trim()) target.write(`[${name}] ${line}\n`);
      });
    prefix(child.stdout, process.stdout);
    prefix(child.stderr, process.stderr);
    child.on("exit", (code, signal) => {
      process.stderr.write(`[${name}] exited with ${signal ?? code}\n`);
      shutdown(code ?? 1);
    });
    return child;
  });
  let stopping = false;
  function shutdown(code) {
    if (stopping) return;
    stopping = true;
    for (const c of children) if (c.exitCode === null) c.kill("SIGTERM");
    setTimeout(() => process.exit(code), 3000).unref();
  }
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => shutdown(0));
}
