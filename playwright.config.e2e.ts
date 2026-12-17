import { expect, test } from "@playwright/test";
import local from "./config/local-stack.json" with { type: "json" };

test("starts Chromium with consistent visual settings", async ({ browser, page }) => {
  expect(browser.browserType().name()).toBe("chromium");
  await page.goto(`http://${local.host}:${local.ports.site}/`);
  expect(await page.evaluate(() => navigator.language)).toBe("en-US");
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("UTC");
  expect(await page.evaluate(() => matchMedia("(prefers-color-scheme: light)").matches)).toBe(true);
});
