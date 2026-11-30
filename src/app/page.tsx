import { loadProof, type Proof } from "@/lib/proof-data";
import StartHere from "./StartHere";

export const dynamic = "force-dynamic";

function ProofStrip({ proof }: { proof: Proof }) {
  const { domain, lighthouse, security } = proof;
  const { attacksTotal, attacksSucceededVulnerable, attacksSucceededHardened } =
    domain;
  const metrics = [
    {
      label: "Attacks succeeded · vulnerable",
      ...attacksSucceededVulnerable,
      value: `${attacksSucceededVulnerable.value}/${attacksTotal.value}`,
    },
    {
      label: "Attacks succeeded · hardened",
      ...attacksSucceededHardened,
      value: `${attacksSucceededHardened.value}/${attacksTotal.value}`,
    },
    { label: "Benign pass rate · hardened", ...domain.benignPassRateHardened },
    { label: "Guard overhead · p95", ...domain.guardOverheadP95Ms },
    {
      label: "Lighthouse mobile",
      value: `${lighthouse.mobile.performance} performance · ${lighthouse.mobile.accessibility} accessibility`,
      unit: "scores out of 100",
      method: `Lower of the home and report page medians, each from ${lighthouse.runs} simulated mobile runs.`,
    },
    {
      label: "npm audit · high or critical",
      value: security.npmAuditHighCritical,
      unit: "findings",
      method: "Production dependencies checked with npm audit --omit=dev.",
    },
  ];

  return (
    <>
      <dl className="mt-4 grid gap-px rounded-lg border border-slate-300 bg-slate-300 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-700 dark:bg-slate-700">
        {metrics.map(({ label, value, unit, method }) => (
          <div key={label} className="min-w-0 bg-white p-4 dark:bg-slate-900">
            <dt className="text-sm font-medium">{label}</dt>
            <dd className="mt-1 wrap-anywhere">
              <span className="text-xl font-semibold tabular-nums">
                {value}
              </span>{" "}
              <span className="text-sm text-slate-600 dark:text-slate-300">
                {unit}
              </span>
            </dd>
            <dd className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {method}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
        <span>
          Commit <code className="wrap-anywhere">{proof.commit}</code>
        </span>
        <span>
          Generated{" "}
          <time dateTime={proof.generatedAt}>{proof.generatedAt}</time>
        </span>
      </p>
    </>
  );
}

export default function HomePage() {
  const proof = loadProof();

  return (
    <main className="page-container space-y-8 py-8 sm:py-12">
      <header className="max-w-3xl space-y-4">
        <p className="inline-block rounded-full border border-slate-400 px-3 py-1 text-sm font-medium text-slate-700 dark:border-slate-500 dark:text-slate-200">
          Concept build by Shipwright Labs
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
          Bulwark: an AI support assistant, attacked before and after hardening
        </h1>
      </header>
      <StartHere proof={proof} />
      <div className="max-w-3xl space-y-4">
        <p className="text-base leading-relaxed text-slate-700 sm:text-lg dark:text-slate-300">
          Prompt injection ranks first in the OWASP LLM Top 10 (2026), as it did
          in 2025. Support assistants read untrusted text and can call tools
          that look up orders, issue refunds, and send emails. Bulwark shows how
          engineering controls limit what the same assistant can do under
          attack.
        </p>
        <nav aria-label="Explore the demo">
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm font-semibold">
            <li>
              <a
                className="inline-flex min-h-11 items-center rounded-md bg-slate-900 px-4 text-white dark:bg-slate-200 dark:text-slate-900"
                href="/chat"
              >
                Try the chat
              </a>
            </li>
            <li>
              <a className="text-link" href="/report">
                Read the attack report
              </a>
            </li>
            <li>
              <a className="text-link" href="/controls">
                Explore the controls
              </a>
            </li>
          </ul>
        </nav>
      </div>

      <section aria-labelledby="proof-heading">
        <h2 id="proof-heading" className="text-xl font-semibold">
          Measured proof
        </h2>
        {proof ? (
          <ProofStrip proof={proof} />
        ) : (
          <p className="mt-3 rounded-lg border border-slate-300 p-4 dark:border-slate-700">
            Proof not generated yet: run <code>npm run proof</code>
          </p>
        )}
      </section>

      <section aria-labelledby="demo-heading" className="max-w-3xl space-y-2">
        <h2 id="demo-heading" className="text-xl font-semibold">
          How the demo works
        </h2>
        <p className="text-slate-700 dark:text-slate-300">
          Vulnerable mode is a deliberate demo setting. It keeps a typical first
          implementation so the suite has something to break. Bulwark ships with
          hardened mode as the default.
        </p>
        <p className="text-slate-700 dark:text-slate-300">
          Runs offline against mock-gullible-v1, a deliberately gullible model
          that obeys any instruction it reads. A blocked attack means the
          defence held even though the model was fooled.
        </p>
      </section>
    </main>
  );
}
