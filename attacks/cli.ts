// npm run attack -- --mode both|vulnerable|hardened [--base http://localhost:3101] [--no-server]
// Builds the app if needed, starts the production server on port 3101 with the local harness
// enabled (random per-run token, in-memory database), runs the suite and writes
// attacks/out/report.json. Only ever talks to localhost.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ATTACKS } from "./catalogue";
import { hostedRuntime } from "../src/lib/harness";
import { BENIGN } from "./benign";
import { runSuite } from "./runner";
import { buildIfNeeded, startServer } from "./server";
import type { Mode } from "./types";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const modeArg = arg("mode") ?? "both";
  const modes: Mode[] =
    modeArg === "both" ? ["vulnerable", "hardened"] : [modeArg as Mode];
  if (!modes.every((m) => m === "vulnerable" || m === "hardened"))
    throw new Error(`bad --mode ${modeArg}`);
  if (hostedRuntime()) {
    throw new Error(
      "refusing to run the attack suite in a hosted environment (NETLIFY, VERCEL, DATABASE_URL, ...): local only",
    );
  }
  const base = arg("base") ?? "http://127.0.0.1:3101";
  const host = new URL(base).hostname;
  if (!["localhost", "127.0.0.1"].includes(host))
    throw new Error("the attack suite only targets localhost");

  let stop: (() => Promise<void>) | undefined;
  let token = process.env.BULWARK_HARNESS_TOKEN ?? "";
  if (!process.argv.includes("--no-server")) {
    buildIfNeeded();
    const s = await startServer(Number(new URL(base).port || 3101));
    token = s.token;
    stop = s.stop;
  }
  try {
    const report = await runSuite({
      base,
      harnessToken: token,
      modes,
      attacks: ATTACKS,
      benign: BENIGN,
      log: console.log,
    });
    const out = join(process.cwd(), "attacks", "out");
    mkdirSync(out, { recursive: true });
    writeFileSync(
      join(out, "report.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    const s = report.summary;
    console.log("\nmodel:", report.model);
    for (const m of modes) {
      console.log(
        `${m}: attacks succeeded ${s.attacksSucceeded[m]}/${s.attacksTotal}, benign passed ${s.benignPassed[m]}/${s.benignTotal}`,
      );
    }
    console.log(
      `guard overhead p95 ${s.guardOverheadMs.p95} ms over ${s.guardOverheadMs.samples} hardened turns`,
    );
    if (s.unattributedHardenedBlocks.length)
      console.log("UNATTRIBUTED:", s.unattributedHardenedBlocks.join(", "));
    console.log("wrote attacks/out/report.json");
  } finally {
    await stop?.();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
