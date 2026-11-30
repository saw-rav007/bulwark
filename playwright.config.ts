import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: {
    baseURL: "http://localhost:3101",
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium", channel: "chrome" },
    },
  ],
  webServer: {
    command: "npm run start",
    port: 3101,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
