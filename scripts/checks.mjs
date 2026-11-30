import { execFile, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const base = "http://localhost:3101";
const headerNames = [
  "strict-transport-security",
  "content-security-policy",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
  "x-frame-options",
  "cross-origin-opener-policy",
  "cross-origin-resource-policy",
];

export async function checkHeaders(base) {
  const origin = new URL(base).origin;
  if (!["http://localhost:3101", "http://127.0.0.1:3101"].includes(origin)) {
    throw new Error("Header checks require a local HTTP server on port 3101");
  }

  const pages = await Promise.all(
    ["/", "/report"].map(async (path) => {
      const response = await fetch(new URL(path, origin), {
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      if (!response.ok)
        throw new Error(`GET ${path} returned HTTP ${response.status}`);

      const csp = response.headers.get("content-security-policy") ?? "";
      const directives = new Map();
      for (const directive of csp.split(";")) {
        const [name, ...sources] = directive.trim().split(/\s+/);
        if (!directives.has(name)) directives.set(name, sources);
      }
      const scripts = directives.get("script-src") ?? [];
      return {
        headers: {
          ...Object.fromEntries(
            headerNames.map((name) => [
              name,
              Boolean(response.headers.get(name)?.trim()),
            ]),
          ),
          "csp-nonce":
            scripts.some((source) => /^'nonce-[\w+/=-]+'$/.test(source)) &&
            !scripts.includes("'unsafe-inline'"),
          "csp-frame-ancestors-none":
            directives.get("frame-ancestors")?.join(" ") === "'none'",
          "csp-connect-src-self":
            directives.get("connect-src")?.join(" ") === "'self'",
        },
        csp: csp.replace(/'nonce-[^']+'/g, "'nonce-…'"),
      };
    }),
  );

  const [home, report] = pages;
  return {
    headers: Object.fromEntries(
      Object.entries(home.headers).map(([name, ok]) => [
        name,
        ok && Reflect.get(report.headers, name),
      ]),
    ),
    csp: home.csp,
  };
}

export async function npmAudit() {
  const audit = spawnSync("npm", ["audit", "--omit=dev", "--json"], {
    shell: process.platform === "win32",
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (audit.error) throw audit.error;
  try {
    const { high, critical } = JSON.parse(audit.stdout).metadata
      .vulnerabilities;
    if (
      Number.isInteger(high) &&
      Number.isInteger(critical) &&
      high >= 0 &&
      critical >= 0
    ) {
      return high + critical;
    }
  } catch (error) {
    throw new Error("npm audit did not return a vulnerability summary", {
      cause: error,
    });
  }
  throw new Error("npm audit returned invalid high or critical counts");
}

export async function semgrep(cwd) {
  const projectDir = resolve(cwd);
  if (
    !(await exec("docker", ["version"], {
      cwd: projectDir,
      timeout: 15_000,
    }).then(
      () => true,
      () => false,
    ))
  ) {
    return saveSemgrep(projectDir, {
      findings: null,
      reason: "docker not available",
    });
  }

  let summary;
  try {
    const { stdout } = await exec(
      "docker",
      [
        "run",
        "--rm",
        "-v",
        `${projectDir}:/src`,
        "semgrep/semgrep",
        "semgrep",
        "scan",
        "--config",
        "p/default",
        "--json",
        "--metrics=off",
        "--quiet",
        "/src",
      ],
      { cwd: projectDir, timeout: 15 * 60_000, maxBuffer: 32 * 1024 * 1024 },
    );
    const { results } = JSON.parse(stdout);
    summary = {
      findings: results.length,
      results: results.map(({ check_id, path, start }) => ({
        check_id,
        path,
        line: start.line,
      })),
    };
  } catch (error) {
    const reason = error.killed
      ? "Semgrep timed out after 15 minutes"
      : error.stderr?.trim() || error.message;
    summary = { findings: null, reason };
  }
  return saveSemgrep(projectDir, summary);
}

async function saveSemgrep(cwd, summary) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Caller-selected project directory.
  await mkdir(join(cwd, "proof"), { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed output name in the project directory.
  await writeFile(
    join(cwd, "proof", "semgrep.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  return summary;
}

async function main() {
  const { headers, csp } = await checkHeaders(base);
  for (const [name, passed] of Object.entries(headers)) {
    console.log(`${passed ? "PASS" : "FAIL"} ${name}`);
  }
  console.log(`CSP: ${csp}`);
  const highCritical = await npmAudit();
  console.log(`npm audit: ${highCritical} high or critical vulnerabilities`);
  const scan = await semgrep(process.cwd());
  console.log(
    scan.findings === null
      ? `Semgrep: ${scan.reason}`
      : `Semgrep: ${scan.findings} findings`,
  );
  if (Object.values(headers).includes(false) || highCritical > 0)
    process.exitCode = 1;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(`[checks] ${error.message}`);
    process.exitCode = 1;
  });
}
