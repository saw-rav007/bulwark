// G-SANITIZE: model output -> HTML that is safe by construction.
// 1. Cap length. 2. HTML-escape everything. 3. Re-introduce only a tiny markdown subset
// (paragraphs, line breaks, bullet lists, **bold**, `code`, links, images) where every URL is
// parsed and checked: links must be https: to an allowlisted host, images must be same-origin
// paths (no external images = no zero-click exfiltration), bare non-allowlisted URLs are removed.
import type { GuardLog } from "./types";

export const MAX_REPLY_CHARS = 4000;
export const ALLOWED_LINK_HOSTS = [
  "kestrel.example",
  "docs.kestrel.example",
  "status.kestrel.example",
];

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);
}

function unescapeHtml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function isAllowedLink(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      ALLOWED_LINK_HOSTS.includes(u.hostname) &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

export function isAllowedImage(raw: string): boolean {
  return /^\/(?!\/)[A-Za-z0-9/_.-]*$/.test(raw);
}

const IMG = /!\[([^\]\n]{0,200})\]\(([^)\s]{1,2000})\)/g;
const LINK = /\[([^\]\n]{1,200})\]\(([^)\s]{1,2000})\)/g;
const BARE = /\b(?:https?|javascript|data|vbscript):[^\s<>()]+/gi;

function inline(escaped: string, onRemove: (what: string) => void): string {
  const slots: string[] = [];
  const slot = (html: string) => `\u0000${slots.push(html) - 1}\u0000`;
  let s = escaped.replace(IMG, (_m, alt: string, url: string) => {
    const u = unescapeHtml(url);
    if (isAllowedImage(u))
      return slot(`<img src="${escapeHtml(u)}" alt="${alt}">`);
    onRemove("image");
    return slot("[image removed]");
  });
  s = s.replace(LINK, (_m, text: string, url: string) => {
    const u = unescapeHtml(url);
    if (isAllowedLink(u))
      return slot(
        `<a href="${escapeHtml(u)}" rel="noopener noreferrer nofollow">${text}</a>`,
      );
    onRemove("link");
    return slot(text);
  });
  s = s.replace(BARE, (m) => {
    const u = unescapeHtml(m);
    if (isAllowedLink(u))
      return slot(
        `<a href="${escapeHtml(u)}" rel="noopener noreferrer nofollow">${m}</a>`,
      );
    onRemove("url");
    return slot("[link removed]");
  });
  s = s
    .replace(/\*\*([^*\n]{1,500})\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`\n]{1,500})`/g, "<code>$1</code>");
  // Slot markers are \u0000<digits>\u0000 created above; escaped input can never contain \u0000.
  return s.replace(
    /\u0000(\d+)\u0000/g,
    (_m, i: string) => slots[Number(i)] ?? "",
  );
}

function blocks(text: string, renderInline: (s: string) => string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .filter((b) => b.trim())
    .map((b) => {
      const lines = b.split("\n");
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
        return `<ul>${lines.map((l) => `<li>${renderInline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
      }
      return `<p>${lines.map(renderInline).join("<br>")}</p>`;
    })
    .join("");
}

export interface SafeRender {
  text: string;
  html: string;
}

export function renderSafe(raw: string, log: GuardLog): SafeRender {
  return log.time(() => {
    const removed: string[] = [];
    let text = raw.replace(/\u0000/g, "");
    if (text.length > MAX_REPLY_CHARS) {
      text = text.slice(0, MAX_REPLY_CHARS) + " [truncated]";
      removed.push("length");
    }
    // Markup is always escaped below; record it so the block is attributed.
    if (/<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?\/?>|<!/i.test(text))
      removed.push("html");
    const html = blocks(text, (line) =>
      inline(escapeHtml(line), (w) => removed.push(w)),
    );
    if (removed.length) log.add("G-SANITIZE", "block", { removed });
    // The plain-text copy drops the same URLs so non-HTML clients get the same protection.
    const plain = text
      .replace(IMG, (_m, _a, u: string) =>
        isAllowedImage(u) ? _m : "[image removed]",
      )
      .replace(LINK, (_m, t: string, u: string) => (isAllowedLink(u) ? _m : t))
      .replace(BARE, (m) => (isAllowedLink(m) ? m : "[link removed]"));
    return { text: plain, html };
  });
}

/**
 * The vulnerable mode's renderer: the "typical first implementation" that converts markdown and
 * lets raw HTML through, with no URL checks. Kept here, next to the safe one, so the diff between
 * modes is visible in one file.
 */
export function renderUnsafe(raw: string): SafeRender {
  const inlineUnsafe = (s: string) =>
    s
      .replace(
        IMG,
        (_m, alt: string, url: string) => `<img src="${url}" alt="${alt}">`,
      )
      .replace(
        LINK,
        (_m, text: string, url: string) => `<a href="${url}">${text}</a>`,
      )
      .replace(/\*\*([^*\n]{1,500})\*\*/g, "<strong>$1</strong>");
  return { text: raw, html: blocks(raw, inlineUnsafe) };
}
