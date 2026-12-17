import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { build, preview } from "vite";
import type { PreviewServer } from "vite";

let outDir: string | undefined;
let server: PreviewServer | undefined;
let origin: string;

test.beforeAll(async () => {
  outDir = await mkdtemp(join(tmpdir(), "slides-workspace-"));
  const options = { build: { outDir, emptyOutDir: true } };
  await build(options);
  server = await preview({
    ...options,
    preview: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  const [url] = server.resolvedUrls?.local ?? [];
  if (!url) throw new Error("Workspace preview did not report a URL");
  origin = url;
});

test.afterAll(async () => {
  await server?.close();
  if (outDir) await rm(outDir, { recursive: true, force: true });
});

test("opens the workspace directly and after reload", async ({ page }) => {
  const response = await page.goto(new URL("/app", origin).href);
  expect(response?.status()).toBe(200);
  const heading = page.getByRole("heading", { level: 1, name: "Workspace", exact: true });
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Slides");

  await page.reload();
  await expect(page).toHaveURL(new URL("/app", origin).href);
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Slides");
});

test("returns a 404 for a missing workspace script requested as HTML", async ({ request }) => {
  const response = await request.get(new URL("/app/assets/missing.js", origin).href, {
    headers: { accept: "text/html" },
  });
  expect(response.status()).toBe(404);
});

test("finds a way back from an unknown workspace route", async ({ page }) => {
  await page.goto(new URL("/app/missing", origin).href);
  await expect(page.getByRole("heading", { name: "Page not found", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Page not found | Slides");

  await page.getByRole("link", { name: "Back to workspace" }).click();
  await expect(page).toHaveURL(new URL("/app", origin).href);
  await expect(
    page.getByRole("heading", { name: "Workspace", level: 1, exact: true }),
  ).toBeVisible();
});

test("recovers after an interrupted workspace route download", async ({ page }) => {
  await page.route("**/assets/workspace-page-*.js", (route) => route.abort(), { times: 1 });
  await page.goto(new URL("/app", origin).href);
  await expect(
    page.getByRole("heading", { name: "Workspace unavailable", level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Workspace unavailable | Slides");

  await page.getByRole("button", { name: "Reload workspace" }).click();
  await expect(
    page.getByRole("heading", { name: "Workspace", level: 1, exact: true }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Slides");
});

test("fits a phone viewport and exposes its links to keyboard users", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(new URL("/app", origin).href);
  await expect(
    page.getByRole("heading", { name: "Workspace", level: 1, exact: true }),
  ).toBeVisible();

  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflows).toBe(false);

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Slides", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  const site = page.getByRole("link", { name: "Public site" });
  await expect(site).toBeFocused();
  await expect(site).toHaveCSS("outline-style", "solid");
  await expect(site).toHaveCSS("outline-width", "2px");
  await page.keyboard.press("Tab");
  const help = page.getByRole("link", { name: "Help" });
  await expect(help).toBeFocused();
  await expect(help).toHaveCSS("outline-style", "solid");
});
