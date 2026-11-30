import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  reporter: process.env.PW_JSON
    ? [["json", { outputFile: process.env.PW_JSON }]]
    : "list",
  use: {
    baseURL: "http://localhost:3101",
    launchOptions: process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : undefined,
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium", channel: "chrome" },
    },
  ],
  webServer: {
    command: "node scripts/serve-e2e.mjs",
    url: "http://localhost:3101/login",
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
