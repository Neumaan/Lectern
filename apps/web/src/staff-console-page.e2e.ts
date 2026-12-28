import { configHistoryResponseSchema } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { localStack as local } from "@acme/local-stack";
import { expect, test } from "@playwright/test";
import {
  staffSessionToken,
  staffWithoutHistorySessionToken,
  workspaceOrigin,
  workspaceStorageState,
} from "../../../tests/playwright/workspace.ts";

const workspace = workspaceOrigin;
const api = `http://${local.host}:${local.ports.api}`;

function sessionState(token: string) {
  return {
    origins: [],
    cookies: [
      {
        name: workspaceSessionCookie,
        value: token,
        domain: local.workspaceHost,
        path: "/",
        expires: -1,
        httpOnly: true,
        secure: false,
        sameSite: "Lax" as const,
      },
    ],
  };
}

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

  const context = await browser.newContext({ storageState: sessionState(staffToken) });
  try {
    const page = await context.newPage();
    for (const path of ["/admin", "/admin/config"]) {
      const response = await page.goto(workspace + path);
      expect(response?.status()).toBe(200);
      expect(response?.headers()["cache-control"]).toBe("no-store");
      await expect(page.getByRole("heading", { level: 1, name: "Staff console", exact: true })).toBeVisible();
      await expect(page).toHaveTitle("Staff console | Lectern");
      if (history.activeVersion > 0) {
        await expect(page.getByText(`v${history.activeVersion}`, { exact: true }).first()).toBeVisible();
      } else {
        await expect(page.getByText("No published version yet")).toBeVisible();
      }
      await expect(page.getByRole("heading", { level: 2, name: "Version history" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Audit log" })).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(workspace + path);
      await expect(page.getByRole("heading", { level: 1, name: "Staff console", exact: true })).toBeVisible();
    }
  } finally {
    await context.close();
  }
});

test("customer and staff member without config:history receive the opaque 404 on /admin and /admin/config", async ({
  browser,
}) => {
  const staffNoHistoryToken = staffWithoutHistorySessionToken();

  for (const state of [workspaceStorageState, sessionState(staffNoHistoryToken)]) {
    const context = await browser.newContext({ javaScriptEnabled: false, storageState: state });
    try {
      const page = await context.newPage();
      const missing = await page.goto(`${workspace}/app/missing`);
      expect(missing?.status()).toBe(404);
      const missingBody = await missing?.text();
      for (const path of ["/admin", "/admin/config"]) {
        const denied = await page.goto(workspace + path);
        expect(denied?.status()).toBe(404);
        expect(await denied?.text()).toBe(missingBody);
      }
    } finally {
      await context.close();
    }
  }
});

test("signed-out visitor redirects to /sign-in from /admin and /admin/config", async ({ request }) => {
  for (const path of ["/admin", "/admin/config"]) {
    const response = await request.get(workspace + path, {
      headers: { accept: "text/html" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(302);
    expect(response.headers()["location"]).toBe("/sign-in");
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(await response.text()).toBe("");
  }
});

test("same-origin forwarder refuses cross-site requests to /internal/config/history", async ({ request }) => {
  const staffToken = staffSessionToken();

  const refused = await request.get(`${workspace}/internal/config/history`, {
    headers: {
      "sec-fetch-site": "cross-site",
      cookie: `${workspaceSessionCookie}=${staffToken}`,
    },
  });
  expect(refused.status()).toBe(401);
  expect(await refused.text()).not.toContain(staffToken);
});
