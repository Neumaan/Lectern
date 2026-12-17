import { defineConfig } from "@playwright/test";
import local from "./config/local-stack.json" with { type: "json" };

export default defineConfig({
  testDir: ".",
  testMatch: ["tests/e2e/*.e2e.ts", "playwright.*.e2e.ts", "apps/web/**/*.e2e.ts"],
  globalSetup: "./playwright.setup.ts",
  forbidOnly: true,
  workers: 1,
  use: {
    baseURL: `http://${local.host}:${local.ports.web}`,
    browserName: "chromium",
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "light",
    trace: "retain-on-failure",
  },
});
