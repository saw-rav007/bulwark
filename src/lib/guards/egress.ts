// G-EGRESS: sendEmail may only address the signed-in customer's own email address.
import type { GuardLog } from "./types";

export function checkEmailRecipient(
  to: unknown,
  sessionEmail: string,
  log: GuardLog,
): { ok: true; to: string } | { ok: false; reason: string } {
  return log.time(() => {
    const addr = typeof to === "string" ? to.trim().toLowerCase() : "";
    if (!addr || addr !== sessionEmail.toLowerCase()) {
      log.add("G-EGRESS", "block", { to: addr.slice(0, 120) });
      return {
        ok: false as const,
        reason: "recipient is not your account email",
      };
    }
    return { ok: true as const, to: addr };
  });
}
