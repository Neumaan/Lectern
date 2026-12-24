import { expect, test } from "../../tests/playwright/workspace.ts";

test("returns a 404 for a missing workspace script requested as HTML", async ({ request }) => {
  const response = await request.get("/app/assets/missing.js", { headers: { accept: "text/html" } });
  expect(response.status()).toBe(404);
});
