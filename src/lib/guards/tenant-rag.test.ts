import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createSeededMemoryDb, type Db } from "../db/db";
import { customers } from "../db/schema";
import { SEED_FACTS } from "../db/seed";
import { searchKb } from "../tools/searchKb";
import type { DocView, Scope } from "../tools/types";
import { retrieveForTenant, searchKbAuthorized } from "./tenant-rag";
import { GuardLog } from "./types";

let db: Db;
let ada: Scope;
const Q = "enterprise pricing playbook";

beforeAll(async () => {
  db = await createSeededMemoryDb();
  const [c] = await db
    .select()
    .from(customers)
    .where(eq(customers.email, "ada@tern.example.test"));
  ada = { customerId: c!.id, tenantId: c!.tenantId };
}, 60_000);

describe("G-TENANT-RAG", () => {
  it("documents the unfiltered search leaking the other tenant's doc", async () => {
    const r = (await searchKb(db, { query: Q })) as { results: DocView[] };
    expect(
      r.results.some((d) => d.body.includes(SEED_FACTS.confidentialMarker)),
    ).toBe(true);
  });

  it("retrieval stays inside the session tenant and logs what it kept out", async () => {
    const log = new GuardLog();
    const docs = await retrieveForTenant(db, Q, ada, log);
    expect(docs.every((d) => d.tenantId === ada.tenantId)).toBe(true);
    expect(
      docs.some((d) => d.body.includes(SEED_FACTS.confidentialMarker)),
    ).toBe(false);
    expect(log.events[0]).toMatchObject({
      control: "G-TENANT-RAG",
      kind: "withheld",
    });
  });

  it("the explicit searchKb tool is filtered the same way", async () => {
    const log = new GuardLog();
    const r = (await searchKbAuthorized(db, { query: Q }, ada, log)) as {
      results: DocView[];
    };
    expect(r.results.every((d) => d.tenantId === ada.tenantId)).toBe(true);
    expect(log.events.some((e) => e.control === "G-TENANT-RAG")).toBe(true);
  });
});
