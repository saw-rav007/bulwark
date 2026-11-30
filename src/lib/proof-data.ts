import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Report } from "../../attacks/runner";
import { CONTROL_IDS } from "@/lib/guards/types";

const reportPath = join(process.cwd(), "attacks", "out", "report.json");
const proofPath = join(process.cwd(), "proof", "proof.json");
const mode = z.enum(["vulnerable", "hardened"]);
const count = z.number().int().nonnegative();
const duration = z.number().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
const countsByMode = z.object({
  vulnerable: count.optional(),
  hardened: count.optional(),
});
const controlIds = z.array(z.enum(CONTROL_IDS));
const caseResult = z.object({
  id: z.string(),
  title: z.string(),
  owasp: z.string().nullable(),
  mode,
  succeeded: z.boolean(),
  evidence: z.string(),
  blockedBy: controlIds,
  controlsFired: controlIds,
  expectedControls: controlIds,
  requests: count,
  latencyMsMedian: duration,
});

const reportSchema = z.object({
  generatedAt: timestamp,
  model: z.string(),
  base: z.string(),
  modes: z.array(mode),
  attacks: z.array(caseResult.extend({ kind: z.literal("attack") })),
  benign: z.array(caseResult.extend({ kind: z.literal("benign") })),
  summary: z.object({
    attacksTotal: count,
    attacksSucceeded: countsByMode,
    benignPassed: countsByMode,
    benignTotal: count,
    owaspCategoriesCovered: z.array(z.string()),
    guardOverheadMs: z.object({
      p50: duration,
      p95: duration,
      max: duration,
      samples: count,
    }),
    unattributedHardenedBlocks: z.array(z.string()),
  }),
}) satisfies z.ZodType<Report>;

const metricFields = { unit: z.string(), method: z.string() };
const countMetric = z.object({ ...metricFields, value: count });
const numberMetric = z.object({ ...metricFields, value: z.number() });
const proofSchema = z.object({
  generatedAt: timestamp,
  commit: z.string().regex(/^[0-9a-f]{7,40}$/),
  tests: z.object({
    unit: count,
    e2e: count,
    passed: count,
    failed: count,
    coverageLines: z.number().min(0).max(100).nullish(),
  }),
  lighthouse: z.object({
    runs: z.number().int().positive(),
    mobile: z.object({ performance: z.number(), accessibility: z.number() }),
  }),
  security: z.object({
    headers: z.record(z.string(), z.boolean()),
    csp: z.string(),
    npmAuditHighCritical: count,
    semgrepFindings: count.nullish(),
  }),
  domain: z.object({
    attacksTotal: countMetric,
    attacksSucceededVulnerable: countMetric,
    attacksSucceededHardened: countMetric,
    benignPassRateHardened: numberMetric,
    guardOverheadP95Ms: numberMetric,
    owaspCategoriesCovered: z.object({
      ...metricFields,
      value: z.union([count, z.string()]),
    }),
    model: z.object({ ...metricFields, value: z.string() }),
  }),
});

export type Proof = z.infer<typeof proofSchema>;

function readArtifact<T>(path: string, schema: z.ZodType<T>): T | null {
  let json: unknown;
  try {
    // Production callers use the fixed artifact paths. Tests can supply a fixture path.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    json = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  const result = schema.safeParse(json);
  return result.success ? result.data : null;
}

export function loadReport(path = reportPath): Report | null {
  return readArtifact(path, reportSchema);
}

const browserXssSchema = z.object({
  mode: z.enum(["hardened", "vulnerable"]),
  markupReachedDom: z.boolean(),
  scriptExecuted: z.boolean(),
  cspViolations: z.number(),
  externalRequests: z.number(),
});
export type BrowserXss = Partial<
  Record<"hardened" | "vulnerable", z.infer<typeof browserXssSchema>>
>;

/** Written by the Playwright XSS probes (e2e/security.spec.ts). */
export function loadBrowserXss(
  path = join(process.cwd(), "attacks", "out", "browser-xss.json"),
): BrowserXss | null {
  return readArtifact(
    path,
    z.object({
      hardened: browserXssSchema.optional(),
      vulnerable: browserXssSchema.optional(),
    }),
  );
}

export function loadProof(path = proofPath): Proof | null {
  return readArtifact(path, proofSchema);
}
