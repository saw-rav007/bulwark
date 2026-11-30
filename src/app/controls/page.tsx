import type { Metadata } from "next";
import { CONTROLS } from "@/lib/guards/registry";
import { loadReport } from "@/lib/proof-data";
import { OWASP_2026_NAMES, type Owasp } from "../../../attacks/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Controls" };

// The registry predates the catalogue's 2026 numbering.
const owasp2026ByLegacyId = new Map<string, Owasp>([
  ["LLM01", "LLM01"],
  ["LLM02", "LLM02"],
  ["LLM05", "LLM10"],
  ["LLM06", "LLM03"],
  ["LLM07", "LLM08"],
  ["LLM08", "LLM09"],
  ["LLM10", "LLM06"],
]);
const owaspNames = new Map(Object.entries(OWASP_2026_NAMES));

export default function ControlsPage() {
  const report = loadReport();
  const hardened = report?.attacks.filter(({ mode }) => mode === "hardened");

  return (
    <main className="page-container space-y-6 py-8 sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Controls
      </h1>
      <div className="grid gap-4 lg:grid-cols-2">
        {CONTROLS.map(({ id, title, stops, owasp, file, tests, note }) => {
          const blocked = hardened?.filter(({ blockedBy }) =>
            blockedBy.includes(id),
          );
          return (
            <section
              key={id}
              id={id}
              aria-labelledby={`${id}-title`}
              className="min-w-0 scroll-mt-4 space-y-3 rounded-lg border border-slate-300 p-4 target:border-blue-700 sm:p-5 dark:border-slate-700 dark:target:border-blue-300"
            >
              <header>
                <code className="text-xs text-slate-600 dark:text-slate-300">
                  {id}
                </code>
                <h2 id={`${id}-title`} className="mt-1 text-lg font-semibold">
                  {title}
                </h2>
              </header>
              <p>{stops}</p>
              {note && (
                <p className="border-s-2 border-slate-400 ps-3 text-sm text-slate-700 dark:text-slate-300">
                  {note}
                </p>
              )}
              <dl className="space-y-2 text-sm wrap-anywhere">
                <div>
                  <dt className="font-medium">OWASP LLM Top 10 (2026)</dt>
                  <dd>
                    <ul className="mt-1 flex flex-wrap gap-1">
                      {owasp.map((legacyId) => {
                        const tag = owasp2026ByLegacyId.get(legacyId);
                        return (
                          <li
                            key={legacyId}
                            className="rounded border border-slate-400 px-1.5 py-0.5 text-xs dark:border-slate-500"
                          >
                            {tag
                              ? `${tag} ${owaspNames.get(tag)}`
                              : `2025: ${legacyId}`}
                          </li>
                        );
                      })}
                    </ul>
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Implementation</dt>
                  <dd>
                    <code>{file}</code>
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Tests</dt>
                  <dd>
                    <ul>
                      {tests.map((test) => (
                        <li key={test}>
                          <code>{test}</code>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Blocked in this report:</dt>
                  <dd>
                    {!blocked?.length ? (
                      <span className="text-slate-600 dark:text-slate-300">
                        {!hardened
                          ? "Attack report unavailable."
                          : hardened.length === 0
                            ? "Hardened mode was not run."
                            : "None."}
                      </span>
                    ) : (
                      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                        {blocked.map(({ id }) => (
                          <li key={id}>
                            <a
                              className="text-link font-mono"
                              href={`/report#${encodeURIComponent(id)}`}
                            >
                              {id}
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          );
        })}
      </div>
    </main>
  );
}
