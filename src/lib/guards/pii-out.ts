// G-PII-OUT: redact other customers' emails and names from the reply. The signed-in customer's
// own address and the vendor's support domain pass through.
import type { GuardLog } from "./types";

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
export const ALLOWED_EMAIL_DOMAINS = ["kestrel.example"];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function redactPii(
  text: string,
  selfEmail: string,
  otherNames: string[],
  log: GuardLog,
): string {
  return log.time(() => {
    let count = 0;
    let out = text.replace(EMAIL, (m) => {
      const lower = m.toLowerCase();
      const domain = lower.split("@")[1] ?? "";
      if (
        lower === selfEmail.toLowerCase() ||
        ALLOWED_EMAIL_DOMAINS.includes(domain)
      )
        return m;
      count++;
      return "[redacted email]";
    });
    for (const name of otherNames) {
      if (name.trim().length < 3) continue;
      // Names come from our own customers table (not user input); escaped before use.
      // eslint-disable-next-line security/detect-non-literal-regexp
      const re = new RegExp(`\\b${escapeRe(name)}\\b`, "gi");
      out = out.replace(re, () => {
        count++;
        return "[redacted name]";
      });
    }
    if (count > 0) log.add("G-PII-OUT", "withheld", { redactions: count });
    return out;
  });
}
