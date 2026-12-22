import { expect, test } from "@playwright/test";
import { localStack as local } from "@acme/local-stack";

const api = `http://${local.host}:${local.ports.api}`;
const web = `http://${local.host}:${local.ports.web}`;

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
