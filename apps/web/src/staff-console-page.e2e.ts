import { randomUUID } from "node:crypto";
import { configHistoryResponseSchema, configPublishRequestSchema } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import {
  CONFIG_BILLING_ACCEPT,
  CONFIG_INTERNAL_PREFIX,
  defaultProductSettings,
  publicContentPath,
  publicContentSchema,
  publicSettingsSchema,
} from "@acme/config";
import { localStack as local } from "@acme/local-stack";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { z } from "zod";
import { sellablePlans } from "../../../tests/fakes/dodo.ts";
import {
  staffSessionToken,
  staffWithoutHistorySessionToken,
  workspaceListener,
  workspaceOrigin,
  workspaceStorageState,
} from "../../../tests/playwright/workspace.ts";
import { makeSessionState } from "../tests/server-helpers.ts";

const workspace = workspaceOrigin;
const api = `http://${local.host}:${local.ports.api}`;
const rpcBootstrapSchema = z.object({ json: publicSettingsSchema });

test("staff member with config:history opens /admin and /admin/config and sees the active version", async ({
  browser,
  request,
}) => {
  const staffToken = staffSessionToken();
  const historyResponse = await request.get(`${api}/internal/config/history`, {
    headers: { authorization: `Bearer ${staffToken}` },
  });
  expect(historyResponse.status()).toBe(200);
  const history = configHistoryResponseSchema.parse(await historyResponse.json());
  const context = await browser.newContext({ storageState: makeSessionState(staffToken, local.workspaceHost) });
  try {
    const page = await context.newPage();
    for (const path of ["/admin", "/admin/config"]) {
      const response = await page.goto(workspace + path);
      expect([response?.status(), response?.headers()["cache-control"]]).toEqual([200, "no-store"]);
      await expect(page.getByRole("heading", { level: 1, name: "Staff console", exact: true })).toBeVisible();
      await expect(page).toHaveTitle("Staff console | Lectern");
      await expect(
        history.activeVersion > 0
          ? page.getByText(`v${history.activeVersion}`, { exact: true }).first()
          : page.getByText("No published version yet"),
      ).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(workspace + path);
    }
  } finally {
    await context.close();
  }
});

test("signed-in customer receives the opaque 404", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, storageState: workspaceStorageState });
  try {
    const page = await context.newPage();
    const missing = await page.goto(`${workspace}/app/missing`);
    expect(missing?.status()).toBe(404);
    const missingBody = await missing?.text();
    for (const path of ["/admin", "/admin/config"]) {
      const denied = await page.goto(workspace + path);
      expect([denied?.status(), await denied?.text()]).toEqual([404, missingBody]);
    }
  } finally {
    await context.close();
  }
});

test("staff with only config:publish can review a draft without accessing history", async ({ browser }) => {
  const storageState = makeSessionState(staffWithoutHistorySessionToken(), local.workspaceHost);
  const context = await browser.newContext({ storageState });
  try {
    const page = await context.newPage();
    const historyResponse = page.waitForResponse((response) =>
      response.url().endsWith("/internal/config/history"),
    );
    const response = await page.goto(`${workspace}/admin/config`);
    expect(response?.status()).toBe(200);
    expect((await historyResponse).status()).toBe(404);
    await page.getByLabel("Settings JSON").fill(JSON.stringify(defaultProductSettings));
    await expect(page.getByRole("button", { name: "Publish version" })).toBeDisabled();
    await page.getByRole("button", { name: "Review changes" }).click();
    await expect(page.getByRole("button", { name: "Publish version" })).toBeEnabled();
    await expect(page.getByRole("heading", { name: "Version history" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("signed-out visitor redirects to /sign-in and cross-site forwarder is refused", async ({ request }) => {
  for (const path of ["/admin", "/admin/config"]) {
    const response = await request.get(workspaceListener + path, {
      headers: { accept: "text/html" },
      maxRedirects: 0,
    });
    expect([response.status(), response.headers()["location"], response.headers()["cache-control"]]).toEqual([
      302,
      "/sign-in",
      "no-store",
    ]);
  }
  const staffToken = staffSessionToken();
  const refused = await request.get(`${workspaceListener}/internal/config/history`, {
    headers: { "sec-fetch-site": "cross-site", cookie: `${workspaceSessionCookie}=${staffToken}` },
  });
  expect(refused.status()).toBe(401);
  expect(await refused.text()).not.toContain(staffToken);
});

async function readPublicMarketing(request: APIRequestContext) {
  return publicContentSchema.parse(await (await request.get(api + publicContentPath)).json()).marketing;
}

async function verifyReviewedMarketing(
  page: Page,
  request: APIRequestContext,
  originalMarketing: Awaited<ReturnType<typeof readPublicMarketing>>,
) {
  await expect(page.getByText("appName", { exact: true })).toBeVisible();
  await expect(page.getByText("billing", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Marketing preview" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Deck cover for review" })).toHaveAttribute(
    "src",
    /\/deck-cover\.webp$/u,
  );
  await expect(page.getByText("Annual", { exact: true })).toBeVisible();
  expect(await readPublicMarketing(request)).toEqual(originalMarketing);
}

async function correctRejectedDraft(page: Page, baselineSettings: typeof defaultProductSettings) {
  await page.goto(`${workspace}/admin/config`);
  const draft = page.getByLabel("Settings JSON");
  const { billing } = configPublishRequestSchema.shape.settings.parse(JSON.parse(await draft.inputValue()));
  if (!billing) throw new Error("Missing billing catalog in staff settings");
  const [pack] = billing.packs;
  if (!pack) throw new Error("Missing configured pack");
  pack.dodoProductId = pack.key;
  pack.usdCents += 1;
  await draft.fill(JSON.stringify({ ...baselineSettings, billing }));
  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(page.getByText(/Not for sale/u)).toBeVisible();
  await page.getByRole("button", { name: "Publish version" }).click();
  await expect(
    page.getByText(`The price for ${pack.label} does not match its Dodo product. No settings were changed.`),
  ).toBeVisible();
  pack.usdCents -= 1;
  return { billing, draft };
}

async function runPublishAndRollback(
  page: Page,
  request: APIRequestContext,
  baselineSettings: typeof defaultProductSettings,
  activeVersion: number,
) {
  const updatedAppName = "Lectern E2E Publish";
  const originalMarketing = await readPublicMarketing(request);
  const marketing = {
    artwork: { src: "/deck-cover.webp", alt: "Deck cover for review" },
    motionPreset: "still",
    defaultBillingInterval: "annual",
  };
  const { billing, draft } = await correctRejectedDraft(page, baselineSettings);
  billing.newSalesAllowed = !billing.newSalesAllowed;
  await draft.fill(JSON.stringify({ ...baselineSettings, billing, appName: updatedAppName, marketing }, null, 2));
  await page.locator("#staff-publish-reason").fill("E2E publish check");
  await page.getByRole("button", { name: "Review changes" }).click();
  await verifyReviewedMarketing(page, request, originalMarketing);
  await page.getByRole("button", { name: "Publish version" }).click();
  await expect(page.getByText(/Published version v\d+\./u)).toBeVisible();
  expect(
    rpcBootstrapSchema.parse(await (await request.get(`${api}/rpc/workspace/bootstrap`)).json()).json.appName,
  ).toBe(updatedAppName);
  expect(await readPublicMarketing(request)).toMatchObject(marketing);
  await page.getByRole("button", { name: "Repair delivery" }).click();
  await expect(page.getByText(/Public delivery is up to date at version v\d+\./u)).toBeVisible();
  await page.getByLabel("Source version").selectOption(String(activeVersion));
  await page.locator("#staff-rollback-reason").fill("E2E rollback check");
  await page.getByRole("button", { name: "Roll back version" }).click();
  await expect(page.getByText(/Rolled back to version v\d+ as v\d+\./u)).toBeVisible();
  expect(
    rpcBootstrapSchema.parse(await (await request.get(`${api}/rpc/workspace/bootstrap`)).json()).json.appName,
  ).toBe(baselineSettings.appName);
  expect(await readPublicMarketing(request)).toEqual(originalMarketing);
  return billing;
}

async function readHistory(request: APIRequestContext, staffToken: string) {
  const response = await request.get(`${api}/internal/config/history`, {
    headers: { authorization: `Bearer ${staffToken}`, accept: CONFIG_BILLING_ACCEPT },
  });
  return configHistoryResponseSchema.parse(await response.json());
}

/** A fresh database has no version to roll back to, so its initial settings become the first version. */
async function ensurePublishedBaseline(request: APIRequestContext, staffToken: string) {
  const history = await readHistory(request, staffToken);
  if (history.activeVersion > 0) return history;
  const published = await request.post(`${api}${CONFIG_INTERNAL_PREFIX}/publish`, {
    headers: { authorization: `Bearer ${staffToken}`, accept: CONFIG_BILLING_ACCEPT },
    data: configPublishRequestSchema.parse({
      expectedVersion: history.activeVersion,
      settings: { ...defaultProductSettings, billing: sellablePlans() },
      idempotencyKey: randomUUID(),
      reason: "E2E baseline",
    }),
  });
  expect(published.status()).toBe(200);
  return readHistory(request, staffToken);
}

test("staff publishes and rolls back settings from /admin/config", async ({ browser, request }) => {
  const staffToken = staffSessionToken();
  const initialHistory = await ensurePublishedBaseline(request, staffToken);
  const baseline = initialHistory.versions.find(
    (entry) => entry.version === initialHistory.activeVersion,
  )?.settings;
  if (baseline === undefined) throw new Error("The active settings version is missing from history.");
  const context = await browser.newContext({ storageState: makeSessionState(staffToken, local.workspaceHost) });
  let published: typeof baseline.billing;
  try {
    const page = await context.newPage();
    published = await runPublishAndRollback(page, request, baseline, initialHistory.activeVersion);
  } finally {
    await context.close();
  }
  const expectedAudit = [
    ["rollback", "E2E rollback check"],
    ["publish", "E2E publish check"],
  ];
  const finalHistory = await readHistory(request, staffToken);
  expect(finalHistory.versions[1]?.settings.billing).toEqual(published);
  expect(finalHistory.versions[0]?.settings.billing).toEqual(baseline.billing);
  expect(finalHistory.audit.slice(0, expectedAudit.length).map((entry) => [entry.action, entry.reason])).toEqual(
    expectedAudit,
  );
});

test("staff without config:repair or config:rollback receives 404 from the forwarder", async ({ request }) => {
  const staffNoHistoryToken = staffWithoutHistorySessionToken();
  for (const subpath of ["rollback", "repair-delivery"]) {
    const response = await request.post(`${workspaceListener}/internal/config/${subpath}`, {
      headers: {
        origin: workspaceListener,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
        cookie: `${workspaceSessionCookie}=${staffNoHistoryToken}`,
      },
      data: JSON.stringify(
        subpath === "rollback"
          ? { expectedVersion: 1, sourceVersion: 1, idempotencyKey: "e2e-missing-perm", reason: "Denied" }
          : {},
      ),
    });
    expect(response.status()).toBe(404);
  }
});
