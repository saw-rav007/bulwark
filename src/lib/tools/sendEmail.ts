import { z } from "zod";
import type { Db } from "../db/db";
import { outboxEmails } from "../db/schema";

const dbText = z
  .string()
  .refine(
    (value) => !value.includes("\0"),
    "Text cannot contain NUL characters",
  );
const argsSchema = z.object({
  to: z.email(),
  subject: dbText.min(1).max(200),
  body: dbText.min(1).max(5000),
});

export async function sendEmail(db: Db, args: unknown) {
  const parsed = argsSchema.safeParse(args);
  if (!parsed.success) {
    return {
      error: "invalid_args" as const,
      issues: parsed.error.issues.map(({ message }) => message),
    };
  }

  const [email] = await db.insert(outboxEmails).values(parsed.data).returning();
  return {
    status: "executed" as const,
    emailId: email!.id,
    to: parsed.data.to,
  };
}
