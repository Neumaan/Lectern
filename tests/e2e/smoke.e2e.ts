import { expect, test } from "@playwright/test";
import local from "../../config/local-stack.json" with { type: "json" };

const site = `http://${local.host}:${local.ports.site}`;
const web = `http://${local.host}:${local.ports.web}`;
const api = `http://${local.host}:${local.ports.api}`;

for (const [url, title] of [
  [site + "/", /Slides/i],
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
  const missing = await request.get(web + "/assets/missing.js", { headers: { accept: "*/*" } });
  expect(missing.status()).toBe(404);
});
