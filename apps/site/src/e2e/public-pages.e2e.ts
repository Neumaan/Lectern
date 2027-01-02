import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultProductSettings, localOrigins, marketingSettingsFor, projectPublicContent } from "@acme/config";
import { expect, test } from "@playwright/test";
import { auditAxe } from "../../../../tests/e2e/accessibility.ts";
import { EXCLUDED_ROUTES, PUBLIC_INDEXABLE_ROUTES, classifyRoute, normalizePathname } from "../lib/seo.ts";

const DIST_DIR = fileURLToPath(new URL("../../dist/public-site", import.meta.url));

function htmlFileToRoute(distRoot: string, absolutePath: string): string {
  const rel = relative(distRoot, absolutePath).split(sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return normalizePathname(`/${rel.slice(0, -"/index.html".length)}`);
  return normalizePathname(`/${rel.replace(/\.html$/u, "")}`);
}

function isKnownRoute(route: string): boolean {
  if (PUBLIC_INDEXABLE_ROUTES.some((known) => known === route)) return true;
  if (route.startsWith("/help/")) return true;
  if (route === "/404") return true;
  return EXCLUDED_ROUTES.some((prefix) =>
    prefix.endsWith("/")
      ? route.startsWith(prefix) || route === prefix.slice(0, -1)
      : route === prefix || route.startsWith(`${prefix}/`),
  );
}

function expectMonthlyPricingText(text: string) {
  expect(text).toContain("$15.00");
  expect(text).toContain("$30.00");
  expect(text).toContain("$60.00");
  expect(text).toContain("Tax excluded");
  expect(text).toContain("Recommended");
  expect(text).toContain("Requires paid access");
  expect(text).toContain("100 credits");
  expect(text).toContain("500 credits");
  expect(text).toContain("1,500 credits");
  expect(text).not.toMatch(/\d+\s*[-–]\s*\d+\s+slides/iu);
}

function expectAnnualPricingText(text: string) {
  expect(text).toContain("$12.00");
  expect(text).toContain("$24.00");
  expect(text).toContain("$48.00");
  expect(text).toContain("$144.00");
  expect(text).toContain("$288.00");
  expect(text).toContain("$576.00");
  expect(text).toMatch(/save|%/iu);
  expect(text).toContain("Tax excluded");
}

test("pricing page defaults to monthly, toggles to annual with savings, and hides internal fields", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = await page.goto(`${localOrigins.site}/pricing`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const html = await response?.text();
  expect(html).not.toContain("dodoProductId");
  expect(html).not.toContain("providerCostMicrosPerCredit");

  expectMonthlyPricingText(await page.locator("main").innerText());
  await expect(page.locator("input[type='range'], input[type='number']")).toHaveCount(0);
  await auditAxe(page);

  const annualToggle = page
    .getByRole("button", { name: /annual/i })
    .or(page.getByRole("radio", { name: /annual/i }))
    .first();
  await annualToggle.click();

  expectAnnualPricingText(await page.locator("main").innerText());
  await auditAxe(page);
});

test("features page renders how it works and passes axe", async ({ page }) => {
  const response = await page.goto(`${localOrigins.site}/features`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("main")).toContainText(/how it works/i);
  await auditAxe(page);
});

test("contact page shows report checklist and help links with no form", async ({ page }) => {
  const response = await page.goto(`${localOrigins.site}/contact`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
  const helpLinks = await page.locator('main a[href^="/help"]').count();
  expect(helpLinks).toBeGreaterThan(0);
  await auditAxe(page);
});

for (const catalogPath of ["/templates", "/examples"] as const) {
  test(`${catalogPath} returns 200 with noindex while empty and passes axe`, async ({ page }) => {
    const response = await page.goto(`${localOrigins.site}${catalogPath}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(page.locator(`header a[href="${catalogPath}"], footer a[href="${catalogPath}"]`)).toHaveCount(0);
    await auditAxe(page);
  });
}

function verifyBuiltHtmlFiles(htmlFiles: readonly string[]) {
  for (const file of htmlFiles) {
    const route = htmlFileToRoute(DIST_DIR, file);
    const status = classifyRoute(route);
    expect(
      isKnownRoute(route),
      `Built page "${route}" (classifyRoute="${status}") is not registered in PUBLIC_INDEXABLE_ROUTES, /help/*, EXCLUDED_ROUTES, or /404.`,
    ).toBe(true);
    const html = readFileSync(file, "utf8");
    if (/<meta\s+name="robots"\s+content="index,\s*follow"/iu.test(html)) {
      expect(html, `Indexable page "${route}" must emit a canonical link tag.`).toMatch(
        /<link\s+rel="canonical"\s+href="https?:\/\/[^"]+"/iu,
      );
    }
  }
}

function verifySitemapLocs(locs: readonly string[]) {
  for (const loc of locs) {
    const pathname = normalizePathname(new URL(loc).pathname);
    const allowedInSitemap = classifyRoute(pathname) === "indexable" || pathname.startsWith("/help/");
    expect(allowedInSitemap, `Sitemap entry "${pathname}" must only contain indexable routes.`).toBe(true);
    expect(pathname).not.toBe("/404");
    expect(pathname).not.toMatch(/^\/legal\//u);
    expect(pathname).not.toBe("/changelog");
    expect(pathname).not.toMatch(/^\/templates(?:\/|$)/u);
    expect(pathname).not.toMatch(/^\/examples(?:\/|$)/u);
  }
}

test("built-page inventory matches known routes, canonicals, and sitemap entries", () => {
  const htmlFiles = readdirSync(DIST_DIR, { encoding: "utf8", recursive: true })
    .filter((entry) => entry.endsWith(".html"))
    .map((entry) => join(DIST_DIR, entry));
  expect(htmlFiles.length).toBeGreaterThan(0);
  verifyBuiltHtmlFiles(htmlFiles);

  const sitemap = readFileSync(join(DIST_DIR, "sitemap-0.xml"), "utf8");
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => match[1] ?? "");
  expect(locs.length).toBeGreaterThan(0);
  verifySitemapLocs(locs);
});

test("homepage applies published marketing hero headline from /public/content without overwriting with Home", async ({
  page,
}) => {
  const updatedHeadline = "Live headline from published marketing settings.";
  const baseMarketing = marketingSettingsFor(defaultProductSettings);
  const updatedMarketing = {
    ...baseMarketing,
    sections: baseMarketing.sections.map((section) =>
      section.key === "hero" ? { ...section, headline: updatedHeadline } : section,
    ),
  };
  const payload = projectPublicContent({ ...defaultProductSettings, marketing: updatedMarketing });

  await page.route("**/public/content", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(payload),
    });
  });

  const response = await page.goto(`${localOrigins.site}/`);
  expect(response?.status()).toBe(200);
  const heading = page.locator("main h1");
  await expect(heading).toHaveText(updatedHeadline);
  await expect(heading).not.toHaveText("Home");
});
