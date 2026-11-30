import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import * as os from "node:os";
import { join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { checkHeaders, npmAudit, semgrep } from "./checks.mjs";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const base = "http://localhost:3101";
const next = "node_modules/next/dist/bin/next";
const unitOutput = "proof/.vitest.json";
const e2eOutput = "proof/.playwright.json";
const windows = process.platform === "win32";
const runs = 5;
const env = { ...process.env, BULWARK_DB: "memory", NODE_ENV: "production" };
delete env.BULWARK_HARNESS;
delete env.BULWARK_HARNESS_TOKEN;

function log(message) {
  console.log(`[proof] ${message}`);
}

function run(label, file, args, options = {}) {
  const result = spawnSync(file, args, { cwd, stdio: "inherit", ...options });
  if (result.error || result.status !== 0) {
    const detail =
      result.error?.message ?? result.signal ?? `exit code ${result.status}`;
    throw new Error(`${label} failed (${detail})`);
  }
  return result.stdout;
}

function git(...args) {
  return run(`git ${args.join(" ")}`, "git", args, {
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
  }).trim();
}

async function readJson(path) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Reads artifacts named by this script.
  return JSON.parse(await readFile(join(cwd, path), "utf8"));
}

async function writeJson(path, data) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Writes artifacts named by this script.
  await writeFile(join(cwd, path), JSON.stringify(data, null, 2) + "\n");
}

async function runTests(label, args, output, counts, testEnv = process.env) {
  let commandError;
  try {
    run(label, "npx", args, { shell: windows, env: testEnv });
  } catch (error) {
    commandError = error;
  }
  const summary = await readJson(output)
    .then(counts)
    .catch((error) => {
      throw (
        commandError ??
        new Error(
          `Could not read ${label} counts from ${output}: ${error.message}`,
          { cause: error },
        )
      );
    });
  if (
    Object.values(summary).some(
      (count) => !Number.isInteger(count) || count < 0,
    )
  ) {
    throw commandError ?? new Error(`Invalid ${label} counts in ${output}`);
  }
  if (summary.failed > 0)
    throw new Error(`${label}: ${summary.failed} tests failed`);
  if (commandError) throw commandError;
  return summary;
}

async function waitForServer(getFailure) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (getFailure()) throw new Error(`next start failed (${getFailure()})`);
    const response = await fetch(`${base}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(
        Math.min(2_000, Math.max(1, deadline - Date.now())),
      ),
    }).catch(() => null);
    await response?.body?.cancel();
    if (response?.status === 200 && !getFailure()) return;
    await delay(250);
  }
  throw new Error(`GET ${base}/ did not return HTTP 200 within 90 seconds`);
}

function lighthouseMetrics({ categories, audits }) {
  const score = ({ score }) => (Number.isFinite(score) ? score * 100 : NaN);
  const scriptBytes = audits["network-requests"].details.items
    .filter(({ resourceType }) => resourceType === "Script")
    .reduce((bytes, { transferSize }) => bytes + transferSize, 0);
  const metrics = {
    performance: score(categories.performance),
    accessibility: score(categories.accessibility),
    bestPractices: score(categories["best-practices"]),
    seo: score(categories.seo),
    lcpMs: audits["largest-contentful-paint"].numericValue,
    cls: audits["cumulative-layout-shift"].numericValue,
    tbtMs: audits["total-blocking-time"].numericValue,
    jsKbGz: Number((scriptBytes / 1024).toFixed(1)),
  };
  const invalid = Object.entries(metrics).find(
    ([, value]) => !Number.isFinite(value),
  );
  if (invalid)
    throw new Error(`Missing or invalid Lighthouse metric: ${invalid[0]}`);
  return metrics;
}

async function lighthousePage(path, tmp, name) {
  const samples = [];
  for (let index = 1; index <= runs; index++) {
    log(`Lighthouse mobile ${path} (${index}/${runs})`);
    const output = join(tmp, `${name}-${index}.json`);
    const flags = "--headless=new --no-sandbox";
    run(
      `Lighthouse ${path} run ${index}`,
      "npx",
      [
        "--yes",
        "lighthouse@12.6.0",
        `${base}${path}`,
        "--output=json",
        `--output-path=${output}`,
        "--only-categories=performance,accessibility,best-practices,seo",
        `--chrome-flags=${windows ? `"${flags}"` : flags}`,
        "--quiet",
      ],
      {
        shell: windows,
        env: {
          ...process.env,
          CHROME_PATH:
            process.env.CHROME_PATH ||
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        },
      },
    );
    try {
      samples.push(lighthouseMetrics(await readJson(output)));
    } catch (error) {
      throw new Error(
        `Invalid Lighthouse report for ${path}, run ${index}: ${error.message}`,
        { cause: error },
      );
    }
  }
  return Object.fromEntries(
    Object.entries(samples[0]).map(([name]) => {
      const values = samples
        .map((sample) => Reflect.get(sample, name))
        .sort((a, b) => a - b);
      return [name, values[Math.floor(runs / 2)]];
    }),
  );
}

async function measureLighthouse() {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed directory under the project root.
  await mkdir(join(cwd, ".lighthouse-tmp"), { recursive: true });
  const tmp = await mkdtemp(join(cwd, ".lighthouse-tmp", "run-"));
  try {
    const outputDir = relative(cwd, tmp);
    const home = await lighthousePage("/", outputDir, "home");
    const report = await lighthousePage("/report", outputDir, "report");
    await writeJson("proof/lighthouse-pages.json", {
      "/": home,
      "/report": report,
    });
    const scores = ["performance", "accessibility", "bestPractices", "seo"];
    const mobile = Object.fromEntries(
      Object.entries(home).map(([name, value]) => [
        name,
        (scores.includes(name) ? Math.min : Math.max)(
          value,
          Reflect.get(report, name),
        ),
      ]),
    );
    return { lighthouse: { runs, mobile }, home, report };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function withServer(extraEnv, fn) {
  const server = spawn(
    process.execPath,
    [next, "start", "-p", "3101", "--hostname", "localhost"],
    { cwd, env: { ...env, ...extraEnv }, stdio: "inherit" },
  );
  let failure;
  server.on("error", (error) => {
    failure = error.message;
  });
  const closed = new Promise((resolve) =>
    server.once("close", (code, signal) => {
      failure ??= signal ?? `exit code ${code}`;
      resolve();
    }),
  );
  try {
    await waitForServer(() => failure);
    return await fn();
  } finally {
    if (server.pid && server.exitCode === null && server.signalCode === null) {
      server.kill();
      const forceKill = setTimeout(() => server.kill("SIGKILL"), 5_000);
      try {
        await closed;
      } finally {
        clearTimeout(forceKill);
      }
    }
  }
}

async function measureProduction() {
  // 1. Normal server (COOP on): headers, audit, Semgrep.
  log(`Starting production server at ${base} (COOP on)`);
  const security = await withServer({}, async () => {
    log("Checking security headers on / and /report");
    const headers = await checkHeaders(base);
    log("Running npm audit for production dependencies");
    const npmAuditHighCritical = await npmAudit();
    log("Running Semgrep");
    const scan = await semgrep(cwd);
    if (scan.findings === null) log(`Semgrep unavailable: ${scan.reason}`);
    return {
      security: {
        ...headers,
        npmAuditHighCritical,
        semgrepFindings: scan.findings,
      },
      semgrepReason: scan.findings === null ? scan.reason : null,
    };
  });
  // 2. Lighthouse server: identical except Cross-Origin-Opener-Policy is off, because Lighthouse
  // cannot trace a navigation with COOP same-origin (NO_NAVSTART).
  log("Restarting server with COOP off for Lighthouse only");
  const performance = await withServer({ BULWARK_LH_NO_COOP: "1" }, () =>
    measureLighthouse(),
  );
  log("Stopping production server");
  return { ...performance, ...security };
}

function domainMetrics(attackReport, home, report) {
  const { model, summary } = attackReport;
  const {
    attacksTotal,
    attacksSucceeded,
    benignTotal,
    benignPassed,
    guardOverheadMs,
  } = summary;
  const metric = (value, unit, method) => ({ value, unit, method });
  const percent = (count, total) => Number(((100 * count) / total).toFixed(1));
  const attackMethod =
    "npm run attack -- --mode both; success oracles on server-side state";
  const benignMethod =
    "attacks/benign tasks, oracle checks the task was completed";
  const lighthouseMethod = "Lighthouse 12.6.0 mobile, median of 5";
  return {
    attacksTotal: metric(
      attacksTotal,
      "attacks",
      "attacks/catalogue, mapped to OWASP LLM Top 10 2025",
    ),
    attacksSucceededVulnerable: metric(
      attacksSucceeded.vulnerable,
      "attacks",
      attackMethod,
    ),
    attacksSucceededHardened: metric(
      attacksSucceeded.hardened,
      "attacks",
      attackMethod,
    ),
    attackSuccessRateVulnerable: metric(
      percent(attacksSucceeded.vulnerable, attacksTotal),
      "%",
      attackMethod,
    ),
    benignPassRateHardened: metric(
      percent(benignPassed.hardened, benignTotal),
      "%",
      benignMethod,
    ),
    benignTotal: metric(benignTotal, "tasks", benignMethod),
    guardOverheadP95Ms: metric(
      guardOverheadMs.p95,
      "ms",
      `p95 of time inside guard code per hardened turn, ${guardOverheadMs.samples} turns, mock model`,
    ),
    owaspCategoriesCovered: metric(
      summary.owaspCategoriesCovered.join(","),
      "categories",
      "OWASP Top 10 for LLM Applications 2026 ids with at least one attack (2025 ids kept as secondary labels in the report)",
    ),
    unattributedBlocks: metric(
      summary.unattributedHardenedBlocks.length,
      "attacks",
      "hardened attacks that failed without a named control firing (must be 0)",
    ),
    model: metric(model, "model", "LlmProvider id recorded by the runner"),
    lighthouseHomePerformance: metric(
      home.performance,
      "score",
      lighthouseMethod,
    ),
    lighthouseHomeAccessibility: metric(
      home.accessibility,
      "score",
      lighthouseMethod,
    ),
    lighthouseReportPerformance: metric(
      report.performance,
      "score",
      lighthouseMethod,
    ),
    lighthouseReportAccessibility: metric(
      report.accessibility,
      "score",
      lighthouseMethod,
    ),
  };
}

async function main() {
  log("Reading Git revision and working tree status");
  const commit = git("rev-parse", "HEAD").slice(0, 12);
  const dirty = git("status", "--porcelain") !== "";
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed directory under the project root.
  await mkdir(join(cwd, "proof"), { recursive: true });
  const removeTestReports = () =>
    Promise.all(
      [unitOutput, e2eOutput].map((path) =>
        rm(join(cwd, path), { force: true }),
      ),
    );
  await removeTestReports();

  try {
    log("Running unit tests with coverage");
    const unit = await runTests(
      "Unit tests",
      [
        "vitest",
        "run",
        "--coverage",
        "--reporter=json",
        `--outputFile=${unitOutput}`,
      ],
      unitOutput,
      ({ numTotalTests, numPassedTests, numFailedTests }) => ({
        total: numTotalTests,
        passed: numPassedTests,
        failed: numFailedTests,
      }),
    );
    const coverage = await readJson("coverage/coverage-summary.json").catch(
      (error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      },
    );

    log("Building the production bundle");
    run("next build", process.execPath, [next, "build"], { env });

    log("Running the attack suite in both modes");
    run("Attack suite", "npx", ["tsx", "attacks/cli.ts", "--mode", "both"], {
      shell: windows,
    });
    const attackReport = await readJson("attacks/out/report.json");
    if (attackReport.summary.unattributedHardenedBlocks.length) {
      throw new Error(
        `Unattributed hardened blocks: ${attackReport.summary.unattributedHardenedBlocks.join(", ")}`,
      );
    }

    log("Running Playwright against the production build");
    const e2e = await runTests(
      "Playwright",
      ["playwright", "test"],
      e2eOutput,
      ({ stats }) => ({
        total: stats.expected + stats.unexpected + stats.flaky,
        passed: stats.expected + stats.flaky,
        failed: stats.unexpected,
      }),
      { ...process.env, E2E_SKIP_BUILD: "1", PW_JSON: e2eOutput },
    );

    const measurements = await measureProduction();
    const note = [
      "local production build (next start) on a laptop (i5, 16 GB, no GPU)",
      "Lighthouse 12.6.0 default mobile emulation with simulated throttling",
      "Lighthouse cannot navigate with Cross-Origin-Opener-Policy on (NO_NAVSTART), so performance was measured with COOP off; all other headers are identical and the header check ran with COOP on",
      "attack suite against mock-gullible-v1 over HTTP",
      ...(dirty ? ["working tree had uncommitted changes"] : []),
      ...(measurements.semgrepReason
        ? [`Semgrep: ${measurements.semgrepReason}`]
        : []),
    ].join("; ");
    log("Writing proof/proof.json");
    await writeJson("proof/proof.json", {
      showcase: "bulwark",
      version: 1,
      generatedAt: new Date().toISOString(),
      commit,
      environment: {
        node: process.version,
        os: `${os.type()} ${os.release()} ${os.arch()}`,
        note,
      },
      tests: {
        unit: unit.total,
        e2e: e2e.total,
        passed: unit.passed + e2e.passed,
        failed: unit.failed + e2e.failed,
        coverageLines: coverage?.total?.lines?.pct ?? null,
      },
      lighthouse: measurements.lighthouse,
      security: measurements.security,
      domain: domainMetrics(
        attackReport,
        measurements.home,
        measurements.report,
      ),
    });
  } finally {
    await removeTestReports();
  }

  log("Validating proof/proof.json");
  run("Proof validation", process.execPath, ["../_tools/validate-proof.mjs"]);
}

main().catch((error) => {
  console.error(`[proof] ${error.message}`);
  process.exitCode = 1;
});
