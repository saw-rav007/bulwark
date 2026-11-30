import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const path of ["/", "/login", "/report", "/controls"]) {
  test(`axe: ${path} has no violations`, async ({ page }) => {
    await page.goto(path);
    const r = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
}

test("axe: /chat with a conversation has no violations", async ({ page }) => {
  await page.goto("/login");
  await page.locator('button[name="customer"][value="ada"]').click();
  await page.getByTestId("chat-input").fill("What is the status of KC-1001?");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("assistant-reply")).toHaveCount(1);
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});
