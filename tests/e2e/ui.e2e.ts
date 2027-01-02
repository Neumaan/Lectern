import type { Locator, Page, Request, TestInfo } from "@playwright/test";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { defaultLocalization, defaultProductSettings } from "@acme/config";
import { expect, test, workspaceHeaderActions } from "../playwright/workspace.ts";
import { appOrigin, uiRoutes } from "../../config/ui-routes.ts";
import { auditAxe, fitViewport, switchSiteDarkFromFooter, viewports } from "./accessibility.ts";

test.use({ deviceScaleFactor: 1 });

type Route = (typeof uiRoutes)[number];
const firstParty = new Set([appOrigin("site"), appOrigin("web"), appOrigin("api")]);
const productName = defaultProductSettings.appName;
/** The font swap alone cost the help page 0.14 on Linux. */
const fontSwapShiftTolerance = 0.01;

function isMarketingRoute(route: Route) {
  return route.app === "site" && !route.path.startsWith("/help");
}
function pageTitle(route: Route) {
  return "title" in route && route.title ? route.title : route.heading;
}

async function openRoute(page: Page, route: Route) {
  const response = await page.goto(new URL(route.path, appOrigin(route.app)).href);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(route.heading);
  await expect(page).toHaveTitle(`${pageTitle(route)} | ${productName}`);
  await expect(page.getByRole("main")).toBeVisible();
}

function link(page: Page | Locator, name: string) {
  return page.getByRole("link", { name, exact: true });
}

function themeSelect(page: Page) {
  return page.getByRole("combobox", { name: "Select theme" });
}

async function marketingActions(header: Locator, width: number): Promise<Locator[]> {
  const signedIn = await header.locator("a[data-open-workspace]").isVisible();
  const base = [link(header, `${productName} home`)];
  const cta = link(header, signedIn ? "Open workspace" : "Sign in");
  if (width <= 860) return [...base, cta, header.locator("[data-menu-open]")];
  const nav = header.getByRole("navigation", { name: "Site navigation" });
  return [
    ...base,
    nav.getByRole("button", { name: "Product" }),
    link(nav, "Pricing"),
    nav.getByRole("button", { name: "Resources" }),
    cta,
  ];
}

async function actions(page: Page, route: Route, width: number): Promise<Locator[]> {
  const header = page.getByRole("banner");
  const skip = link(page, "Skip to content");
  if (isMarketingRoute(route)) return [skip, ...(await marketingActions(header, width))];
  const common = [skip, link(header, productName), page.locator("site-search button[data-open-modal]")];
  if (route.id === "workspace") return [skip, link(header, productName), ...workspaceHeaderActions(page)];
  if (width >= 800) common.push(themeSelect(page));
  if (route.id !== "help") return common;
  const nav = page.getByRole("navigation", { name: "Site navigation" });
  return [
    ...common,
    link(page, "Signing in and account access"),
    page.locator('a[href="#open-the-workspace"]'),
    page.locator('a[href="#find-your-way-back"]'),
    link(nav, "Home"),
    link(nav, "Open workspace"),
    page.locator("a[rel=next]"),
  ];
}

async function tabTo(page: Page, action: Locator) {
  await page.keyboard.press("Tab");
  await expect(action).toBeFocused();
  await expect(action.and(page.locator(":focus-visible"))).toBeVisible();
  await expect(action).toBeInViewport();
  const focusIndicator = await action.evaluate((element) => {
    const style = getComputedStyle(element);
    return parseFloat(style.outlineWidth) > 0 || style.boxShadow !== "none";
  });
  expect(focusIndicator).toBe(true);
}

async function screenshot(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const filename = `${name}.png`;
  const capture = { fullPage: true, animations: "disabled", caret: "hide", scale: "css" } as const;
  const baseline = testInfo.snapshotPath(filename, { kind: "screenshot" });
  if (!existsSync(baseline)) {
    const path = testInfo.outputPath(filename);
    await page.screenshot({ ...capture, path });
    await testInfo.attach("candidate", { path, contentType: "image/png" });
    throw new Error(`Review candidate ${path} before approving the missing baseline ${baseline}.`);
  }
  await expect(page).toHaveScreenshot(filename, { ...capture, threshold: 0, maxDiffPixels: 0 });
}

async function transfer(request: Request) {
  const { responseBodySize, responseHeadersSize } = await request.sizes();
  const isFirstParty = firstParty.has(new URL(request.url()).origin);
  let compressedJavaScriptBytes = 0;
  if (isFirstParty && request.resourceType() === "script") {
    const response = await request.response();
    if (!response?.ok()) throw new Error(`Script failed to load: ${request.url()}`);
    compressedJavaScriptBytes = gzipSync(await response.body()).length;
  }
  return {
    url: request.url(),
    isFirstParty,
    bytes: Math.max(0, responseBodySize) + Math.max(0, responseHeadersSize),
    compressedJavaScriptBytes,
  };
}

for (const route of uiRoutes) {
  for (const viewport of viewports) {
    test(`${route.id} at ${viewport.width}px passes axe and supports keyboard navigation`, async ({ page }) => {
      if (viewport.width < 1440) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(viewport);
      await openRoute(page, route);
      if (isMarketingRoute(route)) await page.waitForLoadState("networkidle");
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(route.heading);
      await fitViewport(page);
      await auditAxe(page);
      for (const action of await actions(page, route, viewport.width)) await tabTo(page, action);
    });

    test(`${route.id} at ${viewport.width}px matches its light screenshot`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openRoute(page, route);
      await expect(page.locator("html")).toHaveJSProperty("lang", defaultLocalization.locale);
      await screenshot(page, testInfo, `${route.id}-${viewport.width}-light`);
    });
  }

  test(`${route.id} skip link moves keyboard navigation to the content`, async ({ page }) => {
    await page.setViewportSize(viewports[2]);
    await openRoute(page, route);
    await tabTo(page, link(page, "Skip to content"));
    await page.keyboard.press("Enter");
    if (route.id === "workspace" || isMarketingRoute(route)) {
      await expect(page.getByRole("main")).toBeFocused();
      return;
    }
    await expect(page).toHaveURL(/#_top$/u);
    if (route.id === "help") await tabTo(page, link(page, "Signing in and account access"));
  });

  test(`${route.id} keeps its text in place when the web font swaps in`, async ({ page }) => {
    await page.setViewportSize(viewports[0]);
    const font = Promise.withResolvers<undefined>();
    let held = 0;
    await page.route(/\/albert-sans-latin-wght-normal[-.][^/]+\.woff2$/u, async (request) => {
      held += 1;
      await font.promise;
      await request.continue();
    });
    await page.addInitScript(() => {
      let shift = 0;
      Reflect.set(window, "fontSwapShift", shift);
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const value: unknown = Reflect.get(entry, "value");
          if (typeof value === "number") shift += value;
        }
        Reflect.set(window, "fontSwapShift", shift);
      }).observe({ type: "layout-shift", buffered: true });
    });
    try {
      await page.goto(new URL(route.path, appOrigin(route.app)).href, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-family", /Albert Sans Fallback/u);
      await expect.poll(() => held).toBe(1);
    } finally {
      font.resolve(undefined);
    }
    await page.waitForFunction(() =>
      [...document.fonts].some(
        (face) => face.family.replaceAll('"', "") === "Albert Sans Variable" && face.status === "loaded",
      ),
    );
    const shift = await page.evaluate(async () => {
      for (let frame = 0; frame < 2; frame += 1) await new Promise(requestAnimationFrame);
      const shift: unknown = Reflect.get(window, "fontSwapShift");
      return typeof shift === "number" ? shift : 1;
    });
    expect(shift).toBeLessThan(fontSwapShiftTolerance);
    expect(held).toBe(1);
  });

  test(`${route.id} stays within its entry JavaScript transfer budget`, async ({ page }, testInfo) => {
    const requests: Request[] = [];
    page.on("requestfinished", (request) => requests.push(request));
    await openRoute(page, route);
    await page.waitForLoadState("networkidle");
    const resources = await Promise.all(requests.map(transfer));
    const inlineScripts = await page.evaluate(() =>
      Array.from(document.scripts)
        .filter(
          ({ src, type }) =>
            !src && (!type || type === "module" || /^(text|application)\/javascript$/i.test(type)),
        )
        .map(({ text }) => text),
    );
    const inlineJavaScriptBytes = inlineScripts.reduce((bytes, source) => bytes + gzipSync(source).length, 0);
    const firstPartyJavaScriptBytes =
      resources.reduce((bytes, resource) => bytes + resource.compressedJavaScriptBytes, 0) + inlineJavaScriptBytes;
    const report = {
      url: page.url(),
      firstPartyJavaScriptBudgetBytes: route.javascriptKiB * 1024,
      firstPartyJavaScriptBytes,
      inlineJavaScriptBytes,
      thirdPartyTransferBytes: resources
        .filter((item) => !item.isFirstParty)
        .reduce((sum, item) => sum + item.bytes, 0),
      totalTransferBytes: resources.reduce((sum, item) => sum + item.bytes, 0),
      resources,
    };
    const path = testInfo.outputPath(`${route.id}-transfer.json`);
    await writeFile(path, JSON.stringify(report, null, 2));
    await testInfo.attach("route-transfer", { path, contentType: "application/json" });
    expect(firstPartyJavaScriptBytes, "Gzipped first-party JavaScript").toBeLessThanOrEqual(
      report.firstPartyJavaScriptBudgetBytes,
    );
  });

  if (route.app === "site") {
    test(`${route.id} theme changes by keyboard and survives reload`, async ({ page }) => {
      await page.setViewportSize(viewports[2]);
      await openRoute(page, route);
      const html = page.locator("html");
      if (isMarketingRoute(route)) {
        const toggle = page.locator("footer [data-site-theme-switch]");
        await expect(toggle).toHaveAttribute("aria-pressed", "false");
        await toggle.focus();
        await page.keyboard.press("Enter");
      } else {
        for (const action of (await actions(page, route, 1440)).slice(0, 4)) await tabTo(page, action);
        const theme = themeSelect(page);
        await expect(theme).toHaveValue("auto");
        await page.keyboard.press("Home");
        await expect(theme).toHaveValue("dark");
        await expect(theme).toBeFocused();
      }
      await expect(html).toHaveAttribute("data-theme", "dark");
      await page.reload();
      await expect(html).toHaveAttribute("data-theme", "dark");
      await auditAxe(page);
    });

    test(`${route.id} at 1440px matches its dark screenshot`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewports[2]);
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await openRoute(page, route);
      if (isMarketingRoute(route)) {
        await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
        await switchSiteDarkFromFooter(page);
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await auditAxe(page);
      await screenshot(page, testInfo, `${route.id}-1440-dark`);
    });
  }
}

test("workspace is noindex and the missing route offers a keyboard return", async ({ page }) => {
  const origin = appOrigin("web");
  await page.goto(`${origin}/app/missing`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await auditAxe(page);
  await tabTo(page, link(page, "Back to workspace"));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${origin}/app`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Workspace");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /\bnoindex\b/u);
  await tabTo(page, link(page, "Skip to content"));
});

test("an interrupted workspace download presents an accessible restart control", async ({ page }) => {
  await page.route("**/assets/workspace-page-*.js", (route) => route.abort(), { times: 1 });
  await page.goto(`${appOrigin("web")}/app`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Workspace unavailable");
  await auditAxe(page);
  for (const action of [link(page, "Skip to content"), link(page, productName), ...workspaceHeaderActions(page)]) {
    await tabTo(page, action);
  }
  const reload = page.getByRole("button", { name: "Reload workspace" });
  await expect(reload).toBeEnabled();
  await tabTo(page, reload);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Workspace");
  await expect(page).toHaveTitle(`Workspace | ${productName}`);
});
