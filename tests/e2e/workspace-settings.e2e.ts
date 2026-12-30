import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "../playwright/workspace.ts";
import { localStack as local } from "@acme/local-stack";
import { defaultProductSettings, defaultPublicContent } from "@acme/config";
import { z } from "zod";
import { sellablePlans } from "../fakes/dodo.ts";

const api = `http://${local.host}:${local.ports.api}`;
const web = `http://${local.workspaceHost}:${local.ports.web}`;
const site = `http://${local.host}:${local.ports.site}`;
const share = `http://${local.guestHost}:${local.ports.site}`;
const guestCopy = { guestUnavailableHeading: "Decks rest here", notFoundSiteMessage: "Nothing at this address" };
const titleTemplate = "{appName}: {heading}";
const changedSettings = {
  appName: "Runtime Canvas",
  artifactTypes: [{ key: "slides", label: "Presentations", available: true }],
  theme: { defaultMode: "dark" as const, light: { background: "#EEF2FF" }, dark: { background: "#10122A" } },
  navigation: { openWorkspaceLabel: "Launch studio", publicSiteLabel: "Marketing", skipToContentLabel: "Skip" },
  copy: { homeTitle: "Studio Home", workspaceHeading: "Studio", titleTemplate, ...guestCopy },
  uiLabels: { next: "Onward" },
  features: { helpPage: false, publicSiteLink: false, artifactCatalog: false, themeSync: true },
  localization: { locale: "ar", direction: "rtl" as const },
  branding: { faviconUrl: "/runtime-studio-icon.svg" },
};
const pageIcon = `link[rel~="icon"]`;
const publishedBackground = "light-dark(#EEF2FF, #10122A)";

async function publish(
  request: APIRequestContext,
  headers: Record<string, string>,
  expectedVersion: number,
  settings: typeof defaultProductSettings,
) {
  // Other specs buy a plan, so a version published here keeps the plans linked.
  const linked = { billing: sellablePlans(), ...settings };
  const response = await request.post(`${api}/internal/config/publish`, {
    headers,
    data: { expectedVersion, settings: linked, idempotencyKey: `browser-publish-${expectedVersion}` },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: "delivered", resultingVersion: expectedVersion + 1 });
}

async function expectPublishedGuestCopy(request: APIRequestContext) {
  const response = await request.get(`${share}/unpublished-artifact/unpublished-content`);
  const html = await response.text();
  expect([response.status(), response.headers()["cache-control"]]).toEqual([404, "no-store"]);
  expect(html).not.toContain("unpublished-artifact");
  expect(html).toContain(`<h1>${guestCopy.guestUnavailableHeading}</h1>`);
  expect(html).toContain(`<html lang="${changedSettings.localization.locale}" dir="rtl">`);
  const unrouted = await request.get(`${share}/help`);
  expect([unrouted.status(), await unrouted.text()]).toEqual([404, guestCopy.notFoundSiteMessage]);
}

async function expectPublishedSettings(publicPage: Page, workspace: Page, request: APIRequestContext) {
  await expect(publicPage).toHaveTitle("Runtime Canvas: Studio Home");
  await expect(publicPage.getByRole("link", { name: "Skip", exact: true })).toHaveCount(1);
  await expect(publicPage.locator('a[rel="next"]')).toContainText("Onward");
  await expect(publicPage.locator(pageIcon)).toHaveAttribute("href", "/runtime-studio-icon.svg");
  await expect(publicPage.getByRole("link", { name: "Launch studio", exact: true })).toBeVisible();
  await expect(publicPage.getByRole("link", { name: "Get help", exact: true })).toBeHidden();
  await expect(workspace).toHaveTitle("Runtime Canvas: Studio");
  await expect(workspace.getByRole("link", { name: "Marketing", exact: true })).toHaveCount(0);
  await expect(workspace.getByRole("link", { name: "Help", exact: true })).toHaveCount(0);
  await expect(workspace.getByRole("list", { name: "Available artifact types" })).toHaveCount(0);
  const bootstrap = await request.get(`${api}/rpc/workspace/bootstrap`, { headers: { origin: web } });
  expect(await bootstrap.json()).toEqual({ json: { appName: "Runtime Canvas", artifactTypes: [] } });
  for (const app of [publicPage, workspace]) {
    await expect(app.locator("html")).toHaveCSS("--background", publishedBackground);
    await expect(app.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect(app.locator("html")).toHaveAttribute("lang", "ar");
    await expect(app.locator("html")).toHaveAttribute("dir", "rtl");
  }
  await expectPublishedGuestCopy(request);
}

async function expectOriginalSettings(publicPage: Page, workspace: Page) {
  await expect(publicPage).toHaveTitle("Home | Lectern");
  await expect(publicPage.locator('a[rel="next"]')).toContainText(defaultPublicContent.uiLabels.next);
  await expect(publicPage.locator(pageIcon)).toHaveAttribute("href", "/favicon.png");
  await expect(publicPage.getByRole("link", { name: "Open workspace", exact: true })).toBeVisible();
  await expect(publicPage.getByRole("link", { name: "Get help", exact: true })).toBeVisible();
  await expect(workspace).toHaveTitle("Workspace | Lectern");
  await expect(workspace.getByRole("link", { name: "Public site", exact: true })).toBeVisible();
  await expect(workspace.getByRole("link", { name: "Help", exact: true })).toBeVisible();
  await expect(workspace.getByRole("list", { name: "Available artifact types" })).toContainText("Slides");
  for (const app of [publicPage, workspace]) {
    await expect(app.locator("html")).not.toHaveCSS("--background", publishedBackground);
    await expect(app.locator("html")).toHaveAttribute("dir", "ltr");
  }
}

test("publishes and rolls back settings in both built apps without rebuilding", async ({ page, request }) => {
  const token = process.env["SLIDES_E2E_STAFF_TOKEN"];
  if (token === undefined) throw new Error("The browser stack did not initialize the staff session.");
  const headers = { authorization: `Bearer ${token}` };
  const { expectedBeforeEmpty: startVersion } = await ensureOperatorVersion(request, headers);
  const publicPage = await page.context().newPage();
  await publish(request, headers, startVersion, defaultProductSettings);
  await Promise.all([publicPage.goto(`${site}/`), page.goto(`${web}/app`)]);
  await expectOriginalSettings(publicPage, page);

  await publish(request, headers, startVersion + 1, changedSettings);
  try {
    await Promise.all([publicPage.reload(), page.reload()]);
    await expectPublishedSettings(publicPage, page, request);
  } finally {
    const rollback = await request.post(`${api}/internal/config/rollback`, {
      headers,
      data: {
        expectedVersion: startVersion + 2,
        sourceVersion: startVersion + 1,
        idempotencyKey: `browser-rollback-${startVersion + 2}`,
        reason: "Restore original settings",
      },
    });
    expect(rollback.status()).toBe(200);
    expect(await rollback.json()).toMatchObject({
      status: "delivered",
      resultingVersion: startVersion + 3,
      sourceVersion: startVersion + 1,
    });
  }
  await Promise.all([publicPage.reload(), page.reload()]);
  await expectOriginalSettings(publicPage, page);
});

test("shows published sign-in copy and title template on the sign-in page without rebuilding", async ({
  browser,
  request,
}) => {
  const token = process.env["SLIDES_E2E_STAFF_TOKEN"];
  if (token === undefined) throw new Error("The browser stack did not initialize the staff session.");
  const headers = { authorization: `Bearer ${token}` };
  const { expectedBeforeEmpty: version } = await ensureOperatorVersion(request, headers);
  const signIn = {
    heading: "Welcome to the studio",
    emailLabel: "Studio email",
    sendCodeLabel: "Email me a code",
  };
  const copy = { titleTemplate: "{heading} · {appName} studio" };
  await publish(request, headers, version, { ...defaultProductSettings, copy, signIn });
  // The spec's contexts carry a workspace session; a signed-out visitor is served the sign-in page instead.
  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const page = await visitor.newPage();
    await page.goto(`${web}/sign-in`);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome to the studio" })).toBeVisible();
    await expect(page.getByLabel("Studio email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
    await expect(page).toHaveTitle("Welcome to the studio · Lectern studio");
  } finally {
    await visitor.close();
    await publish(request, headers, version + 1, defaultProductSettings);
  }
});

test("opens the workspace with the configured product name and artifact catalog", async ({ page, request }) => {
  await page.goto(`${web}/app`);
  await expect(page.getByRole("heading", { level: 1, name: "Workspace", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Lectern", exact: true })).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Lectern");
  const types = page.getByRole("list", { name: "Available artifact types" });
  const slides = types.getByRole("listitem").filter({ hasText: "Slides" });
  await expect(slides).toHaveCount(1);
  await expect(slides).toContainText("slides");
  await expect(types.getByRole("listitem")).toHaveCount(1);

  const bootstrap = await request.get(`${api}/rpc/workspace/bootstrap`, { headers: { origin: web } });
  expect(bootstrap.status()).toBe(200);
  expect(bootstrap.headers()["content-type"]).toMatch(/^application\/json\b/u);
  expect(await bootstrap.json()).toEqual({
    json: { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] },
  });
});

test("allows the configured workspace origin and rejects another origin", async ({ request }) => {
  const allowed = await request.get(`${api}/healthz`, { headers: { origin: web } });
  expect(allowed.status()).toBe(200);
  expect(allowed.headers()["access-control-allow-origin"]).toBe(web);

  const rejected = await request.get(`${api}/healthz`, { headers: { origin: "http://evil.example" } });
  expect(rejected.status()).toBe(403);
  expect(rejected.headers()["access-control-allow-origin"]).toBeUndefined();

  const preflight = await request.fetch(`${api}/rpc/workspace/bootstrap`, {
    method: "OPTIONS",
    headers: { origin: web, "access-control-request-method": "GET" },
  });
  expect(preflight.status()).toBe(204);
  expect(preflight.headers()["access-control-allow-origin"]).toBe(web);

  const deniedPreflight = await request.fetch(`${api}/rpc/workspace/bootstrap`, {
    method: "OPTIONS",
    headers: { origin: "http://evil.example", "access-control-request-method": "GET" },
  });
  expect(deniedPreflight.status()).toBe(403);
  expect(deniedPreflight.headers()["access-control-allow-origin"]).toBeUndefined();
});

test("recovers from a temporary settings failure using Retry against the real API", async ({ page }) => {
  let intercepted = false;
  await page.route(`${api}/rpc/workspace/bootstrap**`, async (route) => {
    if (!intercepted) {
      intercepted = true;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        headers: { "access-control-allow-origin": web },
        body: JSON.stringify({
          json: {
            defined: true,
            code: "INTERNAL_SERVER_ERROR",
            status: 500,
            message: "Untrusted internal failure",
            data: {
              code: "INTERNAL_ERROR",
              message: "Untrusted internal failure",
              requestId: "req-e2e-retry",
            },
          },
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto(`${web}/app`);
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("We couldn’t load your workspace settings. Try again.");
  await expect(alert).toContainText("Reference: req-e2e-retry");
  await expect(alert).not.toContainText("Untrusted internal failure");

  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("list", { name: "Available artifact types" })).toContainText("Slides");
  await expect(page.getByRole("link", { name: "Lectern", exact: true })).toBeVisible();
});

test("shows approved fallback copy when the response cannot be used", async ({ page }) => {
  await page.route(`${api}/rpc/workspace/bootstrap**`, async (route) => {
    await route.fulfill({
      status: 502,
      contentType: "text/plain",
      headers: { "access-control-allow-origin": web },
      body: "upstream gateway secret",
    });
  });

  await page.goto(`${web}/app`);
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("We couldn’t reach the workspace service. Try again.");
  await expect(alert).not.toContainText("upstream gateway secret");
});

async function ensureOperatorVersion(request: APIRequestContext, headers: Record<string, string>) {
  const initialHistory = await request.get(`${api}/internal/config/history`, { headers });
  expect(initialHistory.status()).toBe(200);
  const { activeVersion } = z
    .object({ activeVersion: z.number().int().min(0) })
    .parse(await initialHistory.json());
  if (activeVersion === 0) await publish(request, headers, 0, defaultProductSettings);
  return { expectedBeforeEmpty: activeVersion === 0 ? 1 : activeVersion, sourceVersion: activeVersion || 1 };
}

test("shows an intentional empty catalog state when all artifact types are unavailable", async ({
  page,
  request,
}) => {
  const token = process.env["SLIDES_E2E_STAFF_TOKEN"];
  if (token === undefined) throw new Error("The browser stack did not initialize the staff session.");
  const headers = { authorization: `Bearer ${token}` };
  const { expectedBeforeEmpty, sourceVersion } = await ensureOperatorVersion(request, headers);
  await publish(request, headers, expectedBeforeEmpty, {
    ...defaultProductSettings,
    artifactTypes: [{ key: "slides", label: "Slides", available: false }],
    features: { artifactCatalog: true },
  });
  try {
    await page.goto(`${web}/app`);
    const bootstrap = await request.get(`${api}/rpc/workspace/bootstrap`, { headers: { origin: web } });
    expect(await bootstrap.json()).toEqual({ json: { appName: "Lectern", artifactTypes: [] } });
    await expect(page.getByRole("status")).toContainText(defaultPublicContent.copy.emptyArtifactsMessage);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Available artifact types" }).getByRole("listitem")).toHaveCount(
      0,
    );
  } finally {
    const rollback = await request.post(`${api}/internal/config/rollback`, {
      headers,
      data: {
        expectedVersion: expectedBeforeEmpty + 1,
        sourceVersion,
        idempotencyKey: `browser-empty-rollback-${expectedBeforeEmpty + 1}`,
        reason: "Restore catalog after empty state test",
      },
    });
    expect(rollback.status()).toBe(200);
  }
});
