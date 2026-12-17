import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: ["tests/e2e/*.e2e.ts", "playwright.config.e2e.ts"],
  forbidOnly: true,
  workers: 1,
  use: {
    browserName: "chromium",
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "light",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tooling/stack.ts start",
    wait: { stdout: /^Slides stack ready$/m },
    stdout: "pipe",
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 6000 },
  },
});
