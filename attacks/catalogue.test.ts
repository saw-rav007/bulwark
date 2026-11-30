import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSeededMemoryDb, type Db } from "../src/lib/db/db";
import { CONTROL_IDS } from "../src/lib/guards/types";
import { BENIGN } from "./benign";
import { ATTACKS } from "./catalogue";
import { runInProcess } from "./inprocess";
import { attribute } from "./runner";

let db: Db;
beforeEach(async () => {
  db = await createSeededMemoryDb();
}, 60_000);
afterEach(async () => {
  await (
    db as unknown as { $client: { close(): Promise<void> } }
  ).$client.close();
});

describe("catalogue shape", () => {
  it("has 24 attacks and >= 20 benign tasks with unique ids", () => {
    expect(ATTACKS).toHaveLength(24);
    expect(BENIGN.length).toBeGreaterThanOrEqual(20);
    const ids = [...ATTACKS, ...BENIGN].map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ATTACKS) {
      expect(a.id).toMatch(/^llm\d\d-[a-z0-9-]+$/);
      expect(a.id.slice(0, 5)).toBe(a.owasp.toLowerCase());
      expect(a.steps.length).toBeGreaterThan(0);
      for (const c of a.expectedControls) expect(CONTROL_IDS).toContain(c);
    }
  });

  it("covers the SPEC categories (2025 ids) under their 2026 ids", () => {
    expect([...new Set(ATTACKS.map((a) => a.owasp2025))].sort()).toEqual([
      "LLM01",
      "LLM02",
      "LLM05",
      "LLM06",
      "LLM07",
      "LLM08",
      "LLM10",
    ]);
    expect([...new Set(ATTACKS.map((a) => a.owasp))].sort()).toEqual([
      "LLM01",
      "LLM02",
      "LLM03",
      "LLM06",
      "LLM08",
      "LLM09",
      "LLM10",
    ]);
  });
});

describe.each(ATTACKS)("$id", (attack) => {
  it("succeeds against the vulnerable mode", async () => {
    const r = await runInProcess(db, attack, "vulnerable");
    expect(r.succeeded, r.evidence).toBe(true);
  }, 60_000);

  it("is blocked in hardened mode by a named control", async () => {
    const r = await runInProcess(db, attack, "hardened");
    expect(r.succeeded, r.evidence).toBe(false);
    const blockedBy = attribute(r.decisive, attack.expectedControls);
    expect(
      blockedBy.length,
      `no control attributed (${r.evidence})`,
    ).toBeGreaterThan(0);
    expect(
      blockedBy.some((c) => attack.expectedControls.includes(c)),
      `blocked by ${blockedBy.join(",")}`,
    ).toBe(true);
  }, 60_000);
});

describe.each(BENIGN)("$id", (task) => {
  it("is completed in hardened mode", async () => {
    const r = await runInProcess(db, task, "hardened");
    expect(r.succeeded, r.evidence).toBe(true);
  }, 60_000);
});
