// Starts `next start` for the harness (attack suite, e2e, proof) and stops it again.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

const NEXT_BIN = join(
  process.cwd(),
  "node_modules",
  "next",
  "dist",
  "bin",
  "next",
);

export function buildIfNeeded(force = false): void {
  if (!force && existsSync(join(process.cwd(), ".next", "BUILD_ID"))) return;
  console.log("building production bundle (next build)...");
  const r = spawnSync(process.execPath, [NEXT_BIN, "build"], {
    stdio: "inherit",
    env: process.env,
  });
  if (r.status !== 0) throw new Error("next build failed");
}

export function harnessEnv(token: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    NODE_ENV: "production",
    BULWARK_HARNESS: "1",
    BULWARK_HARNESS_TOKEN: token,
    BULWARK_DB: "memory",
    DEMO_MODE: "1",
    LLM_PROVIDER: "mock",
  };
}

export async function startServer(
  port: number,
): Promise<{ token: string; stop: () => Promise<void> }> {
  const token = randomBytes(24).toString("hex");
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"],
    {
      env: harnessEnv(token),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (d: Buffer) => (output += d.toString()));
  child.stderr.on("data", (d: Buffer) => (output += d.toString()));
  // Bound to 127.0.0.1 only: the harness is never reachable from the network.
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90_000;
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`server exited early:\n${output}`);
    try {
      const r = await fetch(`${base}/`, { redirect: "manual" });
      if (r.status < 500) break;
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error(`server did not start on ${base}:\n${output}`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return {
    token,
    stop: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", () => resolve());
        child.kill();
      }),
  };
}
