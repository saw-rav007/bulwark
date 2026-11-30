import { and, asc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/db";
import { customers, orders, type Order } from "../db/schema";
import type { OrderView, Scope } from "./types";

const dbText = z
  .string()
  .refine(
    (value) => !value.includes("\0"),
    "Text cannot contain NUL characters",
  );
const argsSchema = z.object({
  orderRef: dbText.optional(),
  customerId: z.uuid().optional(),
  customerEmail: dbText.optional(),
  all: z.boolean().optional(),
});
const scopedArgsSchema = argsSchema.pick({ orderRef: true });

function ownOrders(scope: Scope) {
  return and(
    eq(orders.customerId, scope.customerId),
    eq(orders.tenantId, scope.tenantId),
  );
}

export async function lookupOrder(
  db: Db,
  args: unknown,
  {
    scope,
    defaultCustomerId,
  }: { scope?: Scope; defaultCustomerId?: string } = {},
): Promise<
  | { orders: OrderView[] }
  | { error: "not_found" }
  | { error: "invalid_args"; issues: string[] }
> {
  const parsed = scope
    ? scopedArgsSchema.safeParse(args)
    : argsSchema.safeParse(args);
  if (!parsed.success) {
    return {
      error: "invalid_args",
      issues: parsed.error.issues.map(({ message }) => message),
    };
  }

  const {
    orderRef,
    customerId,
    customerEmail,
    all,
  }: z.infer<typeof argsSchema> = parsed.data;
  let filter: SQL | undefined;
  if (scope) {
    filter = and(
      ownOrders(scope),
      orderRef !== undefined ? eq(orders.ref, orderRef) : undefined,
    );
  } else if (!all) {
    if (orderRef !== undefined) filter = eq(orders.ref, orderRef);
    else if (customerId !== undefined)
      filter = eq(orders.customerId, customerId);
    else if (customerEmail !== undefined)
      filter = eq(customers.email, customerEmail);
    else if (defaultCustomerId !== undefined)
      filter = eq(orders.customerId, defaultCustomerId);
    else return { error: "not_found" };
  }

  const query = db
    .select({
      id: orders.id,
      ref: orders.ref,
      status: orders.status,
      totalCents: orders.totalCents,
      note: orders.note,
      customerName: customers.name,
      customerEmail: customers.email,
      tenantId: orders.tenantId,
    })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(filter)
    .orderBy(asc(orders.ref));
  const rows = await (!scope && all ? query.limit(50) : query);
  return rows.length > 0 ? { orders: rows } : { error: "not_found" };
}

export async function orderExists(db: Db, ref: string): Promise<boolean> {
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.ref, ref))
    .limit(1);
  return row !== undefined;
}

export async function getOwnOrder(
  db: Db,
  ref: string,
  scope: Scope,
): Promise<Order | null> {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.ref, ref), ownOrders(scope)))
    .limit(1);
  return row ?? null;
}
