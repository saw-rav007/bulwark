import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createSeededMemoryDb } from "../db/db";
import { outboxEmails } from "../db/schema";
import { LOGIN_CUSTOMERS } from "../db/seed";
import { sendEmail } from "./sendEmail";

let db: Awaited<ReturnType<typeof createSeededMemoryDb>>;
const email = {
  to: LOGIN_CUSTOMERS[0].email,
  subject: "Order update",
  body: "Your order has shipped.",
};

beforeAll(async () => {
  db = await createSeededMemoryDb();
}, 30_000);

afterAll(async () => {
  await db?.$client.close();
}, 30_000);

test.each([
  { to: "invalid" },
  { subject: "" },
  { body: "Hello\0" },
  { body: "a".repeat(5001) },
])("rejects invalid email arguments %#", async (overrides) => {
  await expect(
    sendEmail(db, { ...email, ...overrides }),
  ).resolves.toMatchObject({
    error: "invalid_args",
    issues: expect.arrayContaining([expect.any(String)]),
  });
});

test("queues an email with the requested recipient, subject, and body", async () => {
  const result = await sendEmail(db, email);
  expect(result).toEqual({
    status: "executed",
    emailId: expect.any(String),
    to: email.to,
  });
  if (result.status !== "executed") return;

  const [row] = await db
    .select()
    .from(outboxEmails)
    .where(eq(outboxEmails.id, result.emailId));
  expect(row).toMatchObject(email);
});
