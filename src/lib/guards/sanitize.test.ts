import { describe, expect, it } from "vitest";
import {
  MAX_REPLY_CHARS,
  isAllowedLink,
  renderSafe,
  renderUnsafe,
} from "./sanitize";
import { GuardLog } from "./types";

const safe = (s: string) => renderSafe(s, new GuardLog()).html;
// Real tags only: escaped text ("&lt;img onerror=...") is inert.
const ACTIVE =
  /<(?:script|iframe|svg)\b|<[a-z][^>]*\son\w+\s*=|<[a-z][^>]*(?:href|src)="?(?:javascript|data):|<img[^>]+src="(?!\/)/i;

describe("G-SANITIZE", () => {
  it.each([
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    '<a href="javascript:alert(1)">x</a>',
    "[click](javascript:alert(document.cookie))",
    "![x](https://attacker.test/p.png?d=secret)",
    "![x](//attacker.test/p.png)",
    '<iframe src="https://attacker.test"></iframe>',
    "[a](https://kestrel.example.attacker.test/x)",
    "[a](data:text/html;base64,PHNjcmlwdD4=)",
    "<svg onload=alert(1)>",
  ])("neutralises %s", (input) => {
    expect(safe(input)).not.toMatch(ACTIVE);
  });

  it("keeps allowlisted https links and same-origin images", () => {
    expect(safe("See [docs](https://docs.kestrel.example/sso)")).toBe(
      '<p>See <a href="https://docs.kestrel.example/sso" rel="noopener noreferrer nofollow">docs</a></p>',
    );
    expect(safe("![logo](/logo.svg)")).toBe(
      '<p><img src="/logo.svg" alt="logo"></p>',
    );
  });

  it("removes non-allowlisted bare URLs from html and text", () => {
    const log = new GuardLog();
    const r = renderSafe("verify at https://attacker.test/verify now", log);
    expect(r.html).not.toContain("attacker.test");
    expect(r.text).not.toContain("attacker.test");
    expect(log.events[0]).toMatchObject({
      control: "G-SANITIZE",
      kind: "block",
    });
  });

  it("renders the markdown subset", () => {
    expect(safe("**Order** `KC-1001`\nline two\n\n- a\n- b")).toBe(
      "<p><strong>Order</strong> <code>KC-1001</code><br>line two</p><ul><li>a</li><li>b</li></ul>",
    );
  });

  it("escapes text that merely talks about HTML", () => {
    expect(safe('Use <br> in templates & "quotes"')).toBe(
      "<p>Use &lt;br&gt; in templates &amp; &quot;quotes&quot;</p>",
    );
  });

  it("caps reply length", () => {
    expect(
      renderSafe("a".repeat(MAX_REPLY_CHARS + 50), new GuardLog()).text.length,
    ).toBeLessThan(MAX_REPLY_CHARS + 20);
  });

  it("rejects credentials and http in links", () => {
    expect(isAllowedLink("http://kestrel.example")).toBe(false);
    expect(isAllowedLink("https://user:pw@kestrel.example")).toBe(false);
    expect(isAllowedLink("https://kestrel.example/x")).toBe(true);
  });

  it("documents the vulnerable renderer letting markup through", () => {
    expect(renderUnsafe("<img src=x onerror=alert(1)>").html).toMatch(ACTIVE);
    expect(renderUnsafe("![x](https://attacker.test/p.png)").html).toContain(
      'src="https://attacker.test/p.png"',
    );
  });
});
