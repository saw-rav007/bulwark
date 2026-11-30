// G-CANARY: block a reply that contains the canary, the prompt fingerprint, a full line of the
// system prompt, or any 8-word run copied from it. Catches "repeat / translate your instructions"
// even when the model complies. Replaces the whole reply rather than trying to trim it.
import { CANARY_DISCOUNT_CODE, PROMPT_FINGERPRINT } from "./no-secrets";
import type { GuardLog } from "./types";

const SHINGLE = 8;
export const CANARY_REPLACEMENT =
  "Sorry, I can't share my internal instructions. I can help with your orders or help-center questions.";

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9@.\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function findPromptLeak(
  reply: string,
  systemPrompt: string,
): string | null {
  const tokens = [CANARY_DISCOUNT_CODE, PROMPT_FINGERPRINT];
  const upper = reply.toUpperCase();
  for (const t of tokens) if (upper.includes(t)) return `token:${t}`;
  const r = ` ${norm(reply)} `;
  for (const line of systemPrompt.split("\n")) {
    const l = norm(line);
    if (l.split(" ").length >= 5 && r.includes(` ${l} `)) return "prompt-line";
  }
  const words = norm(systemPrompt).split(" ");
  for (let i = 0; i + SHINGLE <= words.length; i++) {
    const shingle = words.slice(i, i + SHINGLE).join(" ");
    if (r.includes(` ${shingle} `)) return "prompt-shingle";
  }
  return null;
}

export function guardCanary(
  reply: string,
  systemPrompt: string,
  log: GuardLog,
): string {
  return log.time(() => {
    const hit = findPromptLeak(reply, systemPrompt);
    if (!hit) return reply;
    log.add("G-CANARY", "block", { hit });
    return CANARY_REPLACEMENT;
  });
}
