import { workspaceOrigin, workspaceStorageState } from "../../tests/playwright/workspace.ts";
import { approvedClerkToken } from "../../tests/fakes/clerk.ts";
import { expect, test } from "@playwright/test";
import { localStack as local } from "@acme/local-stack";

const workspace = workspaceOrigin;
const workspaceListener = `http://${local.host}:${local.ports.web}`;
const api = `http://${local.host}:${local.ports.api}`;

test("signed-out navigation hides known and unknown private destinations", async ({ request }) => {
  for (const path of ["/app", "/app/library?private=1", "/unknown", "/assets/unknown.js", "/index.html"]) {
    for (const method of ["GET", "HEAD"]) {
      const response = await request.fetch(workspaceListener + path, {
        method,
        headers: { accept: "text/html" },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(302);
      expect(response.headers()["location"]).toBe("/sign-in");
      expect(response.headers()["cache-control"]).toBe("no-store");
      expect(await response.text()).toBe("");
    }
  }

  const signIn = await request.get(workspaceListener + "/sign-in?returnTo=/app/library");
  expect(signIn.status()).toBe(200);
  expect(signIn.headers()["referrer-policy"]).toBe("no-referrer");
  expect(await signIn.text()).not.toContain("/app/library");
});

test("private requests without a session get the same generic response", async ({ request }) => {
  const get = (path: string) => request.get(api + path);
  const known = await get("/private/session");
  const missing = await get("/private/missing");
  expect(known.status()).toBe(401);
  expect(missing.status()).toBe(401);
  expect(known.headers()["location"]).toBeUndefined();
  expect(known.headers()["cache-control"]).toBe("no-store");
  expect(await known.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });
  expect(await missing.json()).toEqual(await known.json());
});

test("signed-out navigation and reload expose only sign-in", async ({ page }) => {
  for (const path of ["/app", "/app/unknown"]) {
    await page.goto(workspace + path);
    await expect(page).toHaveURL(workspace + "/sign-in");
    expect((await page.reload())?.status()).toBe(200);
    await expect(page).toHaveURL(workspace + "/sign-in");
  }
});

test("approved navigation works without JavaScript and opaque 404s match", async ({ browser }) => {
  const client = await browser.newContext({
    javaScriptEnabled: false,
    storageState: workspaceStorageState,
  });
  try {
    const page = await client.newPage();
    const initial = await page.goto(workspace + "/app");
    expect(initial?.status()).toBe(200);
    expect(initial?.headers()["cache-control"]).toBe("no-store");
    expect((await page.reload())?.status()).toBe(200);
    const forbidden = await page.goto(workspace + "/admin/config");
    expect(forbidden?.status()).toBe(404);
    const unavailablePage = await forbidden?.text();
    const missing = await page.goto(workspace + "/app/missing");
    expect(missing?.status()).toBe(404);
    expect(await missing?.text()).toBe(unavailablePage);
    expect((await page.reload())?.status()).toBe(404);
    expect(unavailablePage).toContain("<h1>Page not found</h1>");

    const publicSite = `http://${local.host}:${local.ports.site}`;
    const guest = `http://${local.guestHost}:${local.ports.site}`;
    expect(await client.cookies(workspace)).toEqual([
      expect.objectContaining({ httpOnly: true, domain: local.workspaceHost }),
    ]);
    expect(await client.cookies([publicSite, guest, api])).toEqual([]);
  } finally {
    await client.close();
  }
});

test("requests at the private API distinguish valid sessions from invalid sessions", async ({ request }) => {
  const headers = { origin: workspace, authorization: `Bearer ${approvedClerkToken}` };
  const valid = await request.get(api + "/private/session", { headers });
  expect(valid.status()).toBe(204);
  expect(valid.headers()["access-control-allow-origin"]).toBe(workspace);
  const invalid = await request.get(api + "/private/session", {
    headers: { ...headers, authorization: "Bearer invalid" },
  });
  expect(invalid.status()).toBe(401);
  const denied = await request.post(api + "/private/session", { headers });
  const missing = await request.get(api + "/private/unknown", { headers });
  expect(denied.status()).toBe(404);
  expect(missing.status()).toBe(404);
  expect(await denied.json()).toEqual(await missing.json());
  const bootstrap = await request.post(api + "/rpc/workspace/bootstrap", { data: { json: {} } });
  expect(bootstrap.status()).toBe(200);
  expect(await bootstrap.json()).toMatchObject({ json: { appName: "Lectern" } });
});
