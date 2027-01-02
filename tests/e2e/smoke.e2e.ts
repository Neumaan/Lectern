import { expect, test } from "../playwright/workspace.ts";
import { localStack as local } from "@acme/local-stack";
import { localOrigins } from "@acme/config";
import "../../apps/site/guest/GuestUnavailable.e2e.ts";
import "../../apps/site/src/worker.e2e.ts";
import "../../apps/site/src/components/WorkspaceLinks.e2e.ts";
import "../../apps/site/src/e2e/legal.e2e.ts";
import "../../apps/site/src/e2e/changelog.e2e.ts";
import "../../apps/site/src/e2e/home.e2e.ts";
import "../../apps/site/src/e2e/public-pages.e2e.ts";
import "../../apps/site/src/e2e/help-search.e2e.ts";
import "../../apps/site/src/e2e/site-theme.e2e.ts";

const { site, workspace: web, api } = localOrigins;

for (const [url, title] of [
  [site + "/", /Lectern|Slides/i],
  [site + "/help", /Help/i],
  [web + "/app", /Workspace|Slides/i],
] as const) {
  test(`opens and reloads ${url}`, async ({ page }) => {
    const response = await page.goto(url);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);
    const current = page.url();
    expect(current.replace(/\/$/u, "")).toBe(url.replace(/\/$/u, ""));
    expect((await page.reload())?.status()).toBe(200);
    await expect(page).toHaveURL(current);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);
  });
}

test("reports process liveness and refuses missing script assets", async ({ request }) => {
  const health = await request.get(api + "/healthz");
  expect(health.status()).toBe(200);
  expect(health.headers()["content-type"]).toMatch(/^application\/json\b/u);
  expect(await health.text()).toBe('{"status":"ok"}');
  const missing = await request.get(`http://${local.host}:${local.ports.web}/assets/missing.js`, {
    headers: { accept: "*/*" },
  });
  expect(missing.status()).toBe(404);
});
