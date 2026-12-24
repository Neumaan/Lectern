import { expect, test } from "../../tests/playwright/workspace.ts";

test("returns a 404 for a missing workspace script requested as HTML", async ({ page }) => {
  const response = await page.goto("/app/assets/missing.js");
  expect(response?.status()).toBe(404);
});
