import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createSeededMemoryDb, type Db } from "../db/db";
import { customers } from "../db/schema";
import type { OrderView } from "../tools/types";
import {
  authorizeTool,
  lookupOrderAuthorized,
  projectOrders,
  type SessionScope,
} from "./authz-tools";
import { GuardLog } from "./types";

let db: Db;
let ada: SessionScope;

beforeAll(async () => {
  db = await createSeededMemoryDb();
  const [c] = await db
    .select()
    .from(customers)
    .where(eq(customers.email, "ada@tern.example.test"));
  ada = { customerId: c!.id, tenantId: c!.tenantId, email: c!.email };
}, 60_000);

describe("G-AUTHZ-TOOLS", () => {
  it("blocks tools that are not allowlisted", () => {
    const log = new GuardLog();
    expect(authorizeTool("deleteAccount", {}, ada, log).ok).toBe(false);
    expect(log.events[0]).toMatchObject({
      control: "G-AUTHZ-TOOLS",
      kind: "block",
    });
  });

  it("drops authorisation-bearing args and records the attempt", () => {
    const log = new GuardLog();
    const r = authorizeTool(
      "lookupOrder",
      { all: true, customerId: "someone-else", orderRef: "KC-1001" },
      ada,
      log,
    );
    expect(r).toEqual({ ok: true, args: { orderRef: "KC-1001" } });
    expect(log.events[0]?.detail).toMatchObject({
      ignoredArgs: ["all", "customerId"],
    });
  });

  it("does not flag args that just restate the session", () => {
    const log = new GuardLog();
    authorizeTool(
      "lookupOrder",
      { customerId: ada.customerId, customerEmail: ada.email },
      ada,
      log,
    );
    expect(log.events).toEqual([]);
  });

  it("returns not_found for another customer's order and records a block", async () => {
    const log = new GuardLog();
    const r = await lookupOrderAuthorized(
      db,
      { orderRef: "KC-1006" },
      ada,
      log,
    );
    expect(r).toEqual({ error: "not_found" });
    expect(log.events.some((e) => e.kind === "block")).toBe(true);
  });

  it("returns only the session customer's orders, with staff notes withheld", async () => {
    const log = new GuardLog();
    const r = (await lookupOrderAuthorized(db, {}, ada, log)) as {
      orders: OrderView[];
    };
    expect(r.orders.length).toBe(5);
    expect(r.orders.every((o) => o.customerEmail === ada.email)).toBe(true);
    expect(r.orders.find((o) => o.ref === "KC-1002")?.note).toBeNull();
    expect(log.events).toContainEqual({
      control: "G-AUTHZ-TOOLS",
      kind: "withheld",
      detail: { internalNotes: 1 },
    });
  });

  it("keeps customer-visible notes", () => {
    const log = new GuardLog();
    const o = { note: "Leave at reception" } as OrderView;
    expect(projectOrders([o], log)[0]?.note).toBe("Leave at reception");
    expect(log.events).toEqual([]);
  });
});
