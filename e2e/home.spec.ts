import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Proof } from "../src/lib/proof-data";

test.use({ viewport: { width: 360, height: 800 } });

test("home walkthrough shows the steps and recorded results", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");

  const name = "Start here: try it in 60 seconds";
  const strip = page.getByRole("region", { name });
  await expect(strip.getByRole("heading", { name })).toBeVisible();
  const steps = strip.getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(
    steps.nth(0).getByRole("link", { name: "Open the demo" }),
  ).toHaveAttribute("href", "/login");
  await expect(
    steps.nth(1).getByRole("link", { name: "Back to the chat" }),
  ).toHaveAttribute("href", "/chat");
  await expect(
    steps.nth(2).getByRole("link", { name: "Open the report" }),
  ).toHaveAttribute("href", "/report");

  const sentence = strip.getByText(/^In our recorded test run,/);
  if (existsSync("proof/proof.json")) {
    const { domain } = JSON.parse(
      readFileSync("proof/proof.json", "utf8"),
    ) as Proof;
    const {
      attacksTotal,
      attacksSucceededVulnerable,
      attacksSucceededHardened,
    } = domain;
    await expect(sentence).toBeVisible();
    await expect(sentence).toHaveText(
      `In our recorded test run, ${attacksSucceededVulnerable.value}/${attacksTotal.value} attacks worked on the gullible bot and ${attacksSucceededHardened.value}/${attacksTotal.value} worked on the hardened bot.`,
    );
  } else {
    await expect(sentence).toHaveCount(0);
  }
  // 360px: no horizontal overflow; the page H1 comes before the strip's H2.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const headings = await page.locator("h1, h2").allTextContents();
  expect(headings[0]).toMatch(/^Bulwark:/);
  expect(errors).toEqual([]);
});
