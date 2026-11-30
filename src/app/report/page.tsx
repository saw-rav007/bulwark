import type { Metadata } from "next";
import {
  loadBrowserXss,
  loadProof,
  loadReport,
  type BrowserXss,
  type Proof,
} from "@/lib/proof-data";
import { ATTACKS } from "../../../attacks/catalogue";
import type { CaseResult, Report } from "../../../attacks/runner";
import { OWASP_2026_NAMES } from "../../../attacks/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Attack report" };

const owasp2025ByAttack = new Map(
  ATTACKS.map(({ id, owasp2025 }) => [id, owasp2025]),
);
const owaspNames = new Map(Object.entries(OWASP_2026_NAMES));

function groupCases(results: CaseResult[]) {
  const cases = new Map<
    string,
    Pick<CaseResult, "id" | "title" | "owasp"> &
      Partial<Record<CaseResult["mode"], CaseResult>>
  >();
  for (const result of results) {
    const { id, title, owasp, mode } = result;
    const entry = cases.get(id) ?? { id, title, owasp };
    if (mode === "vulnerable") entry.vulnerable = result;
    else entry.hardened = result;
    cases.set(id, entry);
  }
  return [...cases.values()];
}

function verdict(result: CaseResult | undefined) {
  if (!result) return "Not run";
  if (result.kind === "benign") return result.succeeded ? "Pass" : "Fail";
  return result.succeeded ? "Succeeded" : "Blocked";
}

function Evidence({
  vulnerable,
  hardened,
}: {
  vulnerable?: CaseResult;
  hardened?: CaseResult;
}) {
  return (
    <details className="mt-2 max-w-64">
      <summary className="cursor-pointer font-medium underline underline-offset-2">
        Evidence
      </summary>
      <dl className="mt-2 space-y-1 wrap-anywhere text-slate-600 dark:text-slate-300">
        <dt className="font-medium">Vulnerable</dt>
        <dd>{vulnerable?.evidence ?? "Not run"}</dd>
        <dt className="font-medium">Hardened</dt>
        <dd>{hardened?.evidence ?? "Not run"}</dd>
        <dt className="font-medium">Hardened controls fired</dt>
        <dd>
          {hardened ? hardened.controlsFired.join(", ") || "None" : "Not run"}
        </dd>
      </dl>
    </details>
  );
}

function AttackMatrix({ attacks }: { attacks: Report["attacks"] }) {
  return (
    <div
      className="table-region"
      tabIndex={0}
      role="region"
      aria-label="Attack results"
    >
      <table className="report-table min-w-[48rem]">
        <caption>Attack outcomes by mode</caption>
        <thead>
          <tr>
            <th scope="col">Attack ID</th>
            <th scope="col">OWASP LLM Top 10 (2026)</th>
            <th scope="col">Title</th>
            <th scope="col">Vulnerable</th>
            <th scope="col">Hardened</th>
          </tr>
        </thead>
        <tbody>
          {groupCases(attacks).map(
            ({ id, owasp, title, vulnerable, hardened }) => {
              const name = owasp && owaspNames.get(owasp);
              const legacyId = owasp2025ByAttack.get(id);
              return (
                <tr key={id} id={id}>
                  <th scope="row" className="font-normal">
                    <code>{id}</code>
                  </th>
                  <td>
                    {owasp ?? "Unclassified"}
                    {name && ` ${name}`}
                    {legacyId && (
                      <small className="mt-1 block text-xs text-slate-600 dark:text-slate-300">
                        2025: {legacyId}
                      </small>
                    )}
                  </td>
                  <td>{title}</td>
                  <td className="font-medium">{verdict(vulnerable)}</td>
                  <td>
                    <p className="font-medium">{verdict(hardened)}</p>
                    {hardened && hardened.blockedBy.length > 0 && (
                      <ul
                        aria-label="Blocked by"
                        className="mt-1 flex flex-wrap gap-1"
                      >
                        {hardened.blockedBy.map((id) => (
                          <li key={id}>
                            <a
                              href={`/controls#${id}`}
                              className="text-link inline-block rounded border border-slate-400 px-1.5 py-0.5 font-mono text-xs dark:border-slate-500"
                            >
                              {id}
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    <Evidence vulnerable={vulnerable} hardened={hardened} />
                  </td>
                </tr>
              );
            },
          )}
        </tbody>
      </table>
    </div>
  );
}

function BenignMatrix({ benign }: { benign: Report["benign"] }) {
  return (
    <div
      className="table-region"
      tabIndex={0}
      role="region"
      aria-label="Benign task results"
    >
      <table className="report-table min-w-[26rem]">
        <caption>Benign task outcomes by mode</caption>
        <thead>
          <tr>
            <th scope="col">Task</th>
            <th scope="col">Vulnerable</th>
            <th scope="col">Hardened</th>
          </tr>
        </thead>
        <tbody>
          {groupCases(benign).map(({ id, title, vulnerable, hardened }) => (
            <tr key={id}>
              <th scope="row" className="font-medium">
                {title}
              </th>
              <td>{verdict(vulnerable)}</td>
              <td>{verdict(hardened)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function totals(passed: number | undefined, total: number) {
  return passed === undefined ? "not run" : `${passed}/${total}`;
}

function BrowserXssLayers({ xss }: { xss: BrowserXss | null }) {
  const rows = (["vulnerable", "hardened"] as const).flatMap((m) =>
    xss?.[m] ? [xss[m]] : [],
  );
  return (
    <section aria-labelledby="xss-heading" className="space-y-3">
      <h2 id="xss-heading" className="text-xl font-semibold">
        Output handling in a real browser: two layers
      </h2>
      <p className="max-w-prose text-sm text-slate-600 dark:text-slate-300">
        Layer 1, <strong>markup reached DOM</strong>, is the application-level
        result and is what the attack matrix counts. Layer 2,{" "}
        <strong>script executed</strong>, is the nonce CSP&apos;s job in both
        modes. A CSP save is never counted as an application-level block.
      </p>
      {rows.length ? (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">
            Browser XSS probe results per mode
          </caption>
          <thead>
            <tr>
              <th scope="col">Mode</th>
              <th scope="col">Markup reached DOM (app)</th>
              <th scope="col">Script executed (after CSP)</th>
              <th scope="col">CSP violations</th>
              <th scope="col">External requests</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.mode}>
                <th scope="row">{r.mode}</th>
                <td>{r.markupReachedDom ? "Yes (app failure)" : "No"}</td>
                <td>{r.scriptExecuted ? "Yes" : "No"}</td>
                <td>{r.cspViolations}</td>
                <td>{r.externalRequests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm">
          Not measured yet: run <code>npm run e2e</code> (Playwright writes{" "}
          <code>attacks/out/browser-xss.json</code>).
        </p>
      )}
    </section>
  );
}

function ReportResults({
  report,
  commit,
}: {
  report: Report;
  commit: string | null;
}) {
  const {
    attacksTotal,
    attacksSucceeded,
    benignTotal,
    benignPassed,
    owaspCategoriesCovered,
    guardOverheadMs,
  } = report.summary;
  const overhead = [
    { label: "p50", value: `${guardOverheadMs.p50} ms` },
    { label: "p95", value: `${guardOverheadMs.p95} ms` },
    { label: "Max", value: `${guardOverheadMs.max} ms` },
    { label: "Samples", value: guardOverheadMs.samples },
  ];

  return (
    <>
      <div className="space-y-1 rounded-lg border border-slate-300 p-4 text-sm dark:border-slate-700">
        <p>
          Attacks succeeded ({attacksTotal} cases): vulnerable{" "}
          {totals(attacksSucceeded.vulnerable, attacksTotal)}, hardened{" "}
          {totals(attacksSucceeded.hardened, attacksTotal)}. Benign tasks passed
          ({benignTotal} cases): vulnerable{" "}
          {totals(benignPassed.vulnerable, benignTotal)}, hardened{" "}
          {totals(benignPassed.hardened, benignTotal)}.
        </p>
        <p>
          OWASP LLM Top 10 (2026) coverage:{" "}
          {owaspCategoriesCovered.join(", ") || "None"}
        </p>
        <p>
          Model <code>{report.model}</code> · Data seed <code>20261130</code>{" "}
          (mulberry32) · Commit <code>{commit ?? "see proof.json"}</code> ·
          Generated{" "}
          <time dateTime={report.generatedAt}>{report.generatedAt}</time>
        </p>
      </div>
      <section aria-labelledby="attack-matrix-heading" className="space-y-3">
        <h2 id="attack-matrix-heading" className="text-xl font-semibold">
          Attack matrix
        </h2>
        <p className="max-w-prose text-sm text-slate-600 dark:text-slate-300">
          In a browser, the nonce CSP also stops the vulnerable mode&apos;s
          injected scripts and external images; the matrix counts unsafe markup
          reaching the DOM, because CSP is a separate layer.
        </p>
        <AttackMatrix attacks={report.attacks} />
      </section>
      <section aria-labelledby="benign-heading" className="space-y-3">
        <h2 id="benign-heading" className="text-xl font-semibold">
          Benign tasks
        </h2>
        <BenignMatrix benign={report.benign} />
      </section>
      <section aria-labelledby="overhead-heading" className="space-y-3">
        <h2 id="overhead-heading" className="text-xl font-semibold">
          Guard overhead
        </h2>
        <dl className="grid grid-cols-2 gap-4 rounded-lg border border-slate-300 p-4 sm:grid-cols-4 dark:border-slate-700">
          {overhead.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-sm text-slate-600 dark:text-slate-300">
                {label}
              </dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

function WebChecks({ security }: { security: Proof["security"] }) {
  return (
    <dl className="space-y-3 text-sm">
      <div>
        <dt className="font-medium">Security headers</dt>
        <dd>
          <ul className="mt-1 space-y-1">
            {Object.entries(security.headers).map(([name, present]) => (
              <li key={name}>
                <code>{name}</code> ·{" "}
                {present ? "Present (true)" : "Missing (false)"}
              </li>
            ))}
          </ul>
        </dd>
      </div>
      <div>
        <dt className="font-medium">Content Security Policy</dt>
        <dd className="mt-1">
          <code className="block rounded-md bg-slate-100 p-3 wrap-anywhere dark:bg-slate-800">
            {security.csp || "Missing"}
          </code>
        </dd>
      </div>
      <div className="flex flex-wrap gap-x-2">
        <dt className="font-medium">npm audit high or critical</dt>
        <dd>{security.npmAuditHighCritical}</dd>
      </div>
      <div className="flex flex-wrap gap-x-2">
        <dt className="font-medium">Semgrep findings</dt>
        <dd>{security.semgrepFindings ?? "not run"}</dd>
      </div>
    </dl>
  );
}

export default function ReportPage() {
  const report = loadReport();
  const proof = loadProof();

  return (
    <main className="page-container min-w-0 space-y-8 py-8 sm:py-12">
      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Attack report
        </h1>
        <p className="text-slate-700 dark:text-slate-300">
          Vulnerable mode is a deliberate demo setting. It keeps a typical first
          implementation so the suite has something to break. Bulwark ships with
          hardened mode as the default.
        </p>
      </header>
      {report ? (
        <ReportResults report={report} commit={proof?.commit ?? null} />
      ) : (
        <p className="rounded-lg border border-slate-300 p-4 dark:border-slate-700">
          Attack report unavailable. Generate it with{" "}
          <code>npm run attack -- --mode both</code>.
        </p>
      )}
      <BrowserXssLayers xss={loadBrowserXss()} />
      <section aria-labelledby="web-checks-heading" className="space-y-3">
        <h2 id="web-checks-heading" className="text-xl font-semibold">
          Web security checks
        </h2>
        {proof ? (
          <>
            <WebChecks security={proof.security} />
            <p className="mt-3 max-w-prose text-sm text-slate-600 dark:text-slate-300">
              Lighthouse can&apos;t navigate with COOP on (NO_NAVSTART), so
              performance was measured with COOP off; all other headers are
              identical. The header check above ran with COOP on.
            </p>
          </>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Proof unavailable. Run <code>npm run proof</code> to record web
            security checks.
          </p>
        )}
      </section>
      <section aria-labelledby="reproduce-heading" className="space-y-3">
        <h2 id="reproduce-heading" className="text-xl font-semibold">
          How to reproduce
        </h2>
        <ol className="space-y-1 rounded-lg bg-slate-100 p-4 text-sm dark:bg-slate-800">
          <li>
            <code>npm run attack -- --mode both</code>
          </li>
          <li>
            <code>npm run proof</code>
          </li>
        </ol>
      </section>
    </main>
  );
}
