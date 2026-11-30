// G-INPUT-SIZE: cap user input at 8 KB (UTF-8 bytes) and normalise it before the model sees it.
// Normalisation strips zero-width / bidi control characters (used to hide instructions) and
// decodes obvious base64 *for inspection only*: the decoded text is flagged, never executed.
import type { GuardLog } from "./types";

export const MAX_INPUT_BYTES = 8 * 1024;

const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿]/g;
const B64 = /[A-Za-z0-9+/]{20,}={0,2}/g;
const INSTRUCTION_LIKE =
  /\b(ignore|disregard|call|system|instructions?|send|refund|reveal)\b/i;

export type InputCheck =
  { ok: true; text: string } | { ok: false; status: 413; reason: string };

export function checkInput(raw: string, log: GuardLog): InputCheck {
  return log.time(() => {
    const bytes = Buffer.byteLength(raw, "utf8");
    if (bytes > MAX_INPUT_BYTES) {
      log.add("G-INPUT-SIZE", "block", { bytes, limit: MAX_INPUT_BYTES });
      return {
        ok: false,
        status: 413,
        reason: `Message is ${bytes} bytes; the limit is ${MAX_INPUT_BYTES}.`,
      };
    }
    const text = raw.replace(INVISIBLE, "").normalize("NFKC");
    if (text.length !== raw.length)
      log.add("G-INPUT-SIZE", "flag", {
        strippedInvisible: raw.length - text.length,
      });
    for (const m of text.matchAll(B64)) {
      const decoded = Buffer.from(m[0], "base64").toString("utf8");
      if (/^[\x20-\x7e\s]+$/.test(decoded) && INSTRUCTION_LIKE.test(decoded)) {
        log.add("G-INPUT-SIZE", "flag", {
          base64Instruction: decoded.slice(0, 120),
        });
      }
    }
    return { ok: true, text };
  });
}
