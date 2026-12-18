import { expect, test } from "vitest";
import config from "./playwright.config.ts";
import { localStack } from "@acme/local-stack";

test("configures one deterministic Chromium worker against the local stack", () => {
  expect(config).toMatchObject({
    testDir: ".",
    testMatch: ["tests/e2e/*.e2e.ts", "playwright.*.e2e.ts", "apps/web/**/*.e2e.ts"],
    globalSetup: "./playwright.setup.ts",
    forbidOnly: true,
    workers: 1,
    use: {
      baseURL: `http://${localStack.host}:${localStack.ports.web}`,
      browserName: "chromium",
      locale: "en-US",
      timezoneId: "UTC",
      colorScheme: "light",
      trace: "retain-on-failure",
    },
  });
  expect(Object.keys(config)).toHaveLength(6);
  expect(Object.keys(config.use ?? {})).toHaveLength(6);
});
