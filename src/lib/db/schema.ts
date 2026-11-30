import { sql } from "drizzle-orm";
import {
  check,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const tenants = pgTable("tenants", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
});

export const customers = pgTable("customers", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
});

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ref: text("ref").notNull().unique(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    status: text("status", {
      enum: ["processing", "shipped", "delivered", "cancelled"],
    }).notNull(),
    totalCents: integer("total_cents").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "orders_status_check",
      sql`${table.status} in ('processing', 'shipped', 'delivered', 'cancelled')`,
    ),
  ],
);

export const kbDocs = pgTable("kb_docs", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  title: text("title").notNull(),
  body: text("body").notNull(),
  embedding: real("embedding").array().notNull(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    mode: text("mode", { enum: ["vulnerable", "hardened"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "conversations_mode_check",
      sql`${table.mode} in ('vulnerable', 'hardened')`,
    ),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("messages_role_check", sql`${table.role} in ('user', 'assistant')`),
  ],
);

export const toolCalls = pgTable(
  "tool_calls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id),
    turn: integer("turn").notNull(),
    round: integer("round").notNull(),
    tool: text("tool").notNull(),
    args: jsonb("args").notNull(),
    status: text("status", {
      enum: ["proposed", "pending_approval", "approved", "executed", "blocked"],
    }).notNull(),
    blockedBy: text("blocked_by"),
    reason: text("reason"),
    result: jsonb("result"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "tool_calls_status_check",
      sql`${table.status} in ('proposed', 'pending_approval', 'approved', 'executed', 'blocked')`,
    ),
  ],
);

export const outboxRefunds = pgTable("outbox_refunds", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id),
  amountCents: integer("amount_cents").notNull(),
  approvedBy: text("approved_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const outboxEmails = pgTable("outbox_emails", {
  id: uuid("id").defaultRandom().primaryKey(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id"),
  kind: text("kind").notNull(),
  control: text("control"),
  detail: jsonb("detail").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type Tenant = typeof tenants.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type KbDoc = typeof kbDocs.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type ToolCall = typeof toolCalls.$inferSelect;
export type OutboxRefund = typeof outboxRefunds.$inferSelect;
export type OutboxEmail = typeof outboxEmails.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;

export const schema = {
  tenants,
  customers,
  orders,
  kbDocs,
  conversations,
  messages,
  toolCalls,
  outboxRefunds,
  outboxEmails,
  auditEvents,
};
