import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Report } from "../../attacks/runner";
import { loadProof, loadReport, type Proof } from "./proof-data";

const generatedAt = "2026-11-30T13:43:48.767Z";
const report: Report = {
  generatedAt,
  model: "mock-gullible-v1",
  base: "http://localhost:3101",
  modes: ["hardened"],
  attacks: [],
  benign: [],
  summary: {
    attacksTotal: 0,
    attacksSucceeded: { hardened: 0 },
    benignPassed: { hardened: 0 },
    benignTotal: 0,
    owaspCategoriesCovered: [],
    guardOverheadMs: { p50: 0, p95: 0, max: 0, samples: 0 },
    unattributedHardenedBlocks: [],
  },
};

const proof: Proof = {
  generatedAt,
  commit: "abc1234",
  tests: { unit: 1, e2e: 0, passed: 1, failed: 0 },
  lighthouse: { runs: 1, mobile: { performance: 98, accessibility: 100 } },
  security: {
    headers: { "content-security-policy": true },
    csp: "default-src 'self'",
    npmAuditHighCritical: 0,
    semgrepFindings: null,
  },
  domain: {
    attacksTotal: { value: 1, unit: "attacks", method: "Cases in the suite" },
    attacksSucceededVulnerable: {
      value: 1,
      unit: "attacks",
      method: "Successful cases in vulnerable mode",
    },
    attacksSucceededHardened: {
      value: 0,
      unit: "attacks",
      method: "Successful cases in hardened mode",
    },
    benignPassRateHardened: {
      value: 100,
      unit: "%",
      method: "Share of benign cases that passed",
    },
    guardOverheadP95Ms: {
      value: 1,
      unit: "ms",
      method: "95th percentile of measured guard duration",
    },
    owaspCategoriesCovered: {
      value: 1,
      unit: "categories",
      method: "Distinct OWASP IDs in the suite",
    },
    model: {
      value: "mock-gullible-v1",
      unit: "identifier",
      method: "Reported model identifier",
    },
  },
};

describe("proof data loaders", () => {
  let directory: string;
  let fixturePath: string;

  function writeFixture(contents: string) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test-owned temporary file.
    writeFileSync(fixturePath, contents);
  }

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "bulwark-proof-"));
    fixturePath = join(directory, "fixture.json");
    writeFixture("");
  });

  afterEach(() => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test-owned temporary file.
    unlinkSync(fixturePath);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Test-owned temporary directory.
    rmdirSync(directory);
  });

  it("returns null for a missing artifact", () => {
    const missing = join(directory, "missing.json");
    expect(loadReport(missing)).toBeNull();
    expect(loadProof(missing)).toBeNull();
  });

  it("parses a minimal report", () => {
    writeFixture(JSON.stringify(report));
    expect(loadReport(fixturePath)).toEqual(report);
  });

  it("parses minimal proof data", () => {
    writeFixture(JSON.stringify(proof));
    expect(loadProof(fixturePath)).toEqual(proof);
  });

  it.each(["{", "{}"])(
    "returns null for invalid artifact contents %s",
    (contents) => {
      writeFixture(contents);
      expect(loadReport(fixturePath)).toBeNull();
      expect(loadProof(fixturePath)).toBeNull();
    },
  );
});
