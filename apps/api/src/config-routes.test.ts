import { expect, test } from "vitest";
import {
  baseConfigSettings as base,
  createConfigTestHarness,
  publishConfig as publish,
  staffClerk,
} from "./tests/config-routes-harness.ts";

async function setupReviewAndPublish(allowRollback: boolean) {
  const [reviewer, publisher] = [staffClerk("reviewer"), staffClerk("publisher")];
  const h = await createConfigTestHarness(reviewer, publisher);
  await h.grant(await h.signIn(reviewer), "config:history");
  await h.grant(
    await h.signIn(publisher),
    "config:history",
    "config:publish",
    ...(allowRollback ? ["config:rollback" as const] : []),
  );
  return { h, reviewer, publisher };
}

test("hides publish from callers without the grant and rejects invalid payloads with correlated error IDs", async () => {
  const { h, reviewer, publisher } = await setupReviewAndPublish(true);
  const payload = { expectedVersion: 0, idempotencyKey: "k-d", settings: base };
  const denied = await publish(h, reviewer.workspaceToken, payload, "req-deny");
  const missing = await h.missing({
    method: "POST",
    url: "/internal/config/publish",
    token: reviewer.workspaceToken,
    payload,
  });
  expect([denied.statusCode, denied.body, denied.headers["cache-control"]]).toEqual([
    404,
    missing.body,
    missing.headers["cache-control"],
  ]);
  const invalid = await publish(
    h,
    publisher.workspaceToken,
    { expectedVersion: 0, idempotencyKey: "k-b", settings: { appName: "<bad>" } },
    "req-bad",
  );
  expect(invalid.statusCode).toBe(400);
  expect(invalid.json()).toMatchObject({ code: "VALIDATION_ERROR", requestId: "req-bad" });
}, 30_000);

test("refuses to publish a setting it does not know and stores nothing", async () => {
  const publisher = staffClerk("publisher");
  const h = await createConfigTestHarness(publisher);
  await h.grant(await h.signIn(publisher), "config:history", "config:publish");
  const token = publisher.workspaceToken;
  const settings = { ...base, uiLabels: { dockPanel: "Dock panel" } };
  const refused = await publish(h, token, { expectedVersion: 0, idempotencyKey: "k-u", settings }, "req-unknown");
  expect([refused.statusCode, refused.json()]).toMatchObject([400, { requestId: "req-unknown" }]);
  const history = await h.send({ method: "GET", url: "/internal/config/history", token });
  expect(history.json()).toEqual({ activeVersion: 0, versions: [], audit: [] });
}, 30_000);

test("publishes over HTTP, rejects stale writes, and serves history to reviewers", async () => {
  const { h, reviewer, publisher } = await setupReviewAndPublish(false);
  const published = await publish(h, publisher.workspaceToken, {
    expectedVersion: 0,
    idempotencyKey: "k-1",
    settings: { ...base, copy: { homeLead: "Dynamic lead copy." } },
  });
  expect([published.statusCode, published.headers["cache-control"]]).toEqual([200, "no-store"]);
  expect(published.json()).toMatchObject({ status: "delivered", resultingVersion: 1 });
  expect((await h.api.inject("/public/branding")).json()).toEqual({
    appName: "LiveBrand",
    faviconUrl: "/favicon.png",
  });
  expect((await h.api.inject("/public/content")).json()).toMatchObject({
    copy: { homeLead: "Dynamic lead copy." },
  });
  expect(
    (await publish(h, publisher.workspaceToken, { expectedVersion: 0, idempotencyKey: "k-stale", settings: base }))
      .statusCode,
  ).toBe(409);
  const history = await h.send({
    method: "GET",
    url: "/internal/config/history",
    token: reviewer.workspaceToken,
  });
  expect([history.headers["cache-control"], history.json()]).toEqual([
    "no-store",
    expect.objectContaining({ activeVersion: 1 }),
  ]);
  expect(history.json()).not.toHaveProperty("billingDefaults");
}, 30_000);

test("enforces published feature flags and localization across public and RPC routes", async () => {
  const publisher = staffClerk("publisher");
  const h = await createConfigTestHarness(publisher);
  await h.grant(await h.signIn(publisher), "config:publish");
  const settings = {
    ...base,
    theme: { defaultMode: "dark", light: { background: "#EEF2FF" } },
    features: { artifactCatalog: false, themeSync: false, helpPage: false },
    localization: { locale: "ar", direction: "rtl" },
  };
  expect(
    (await publish(h, publisher.workspaceToken, { expectedVersion: 0, idempotencyKey: "k-gated", settings }))
      .statusCode,
  ).toBe(200);
  expect((await h.api.inject("/rpc/workspace/bootstrap")).json()).toEqual({
    json: { appName: "LiveBrand", artifactTypes: [] },
  });
  expect((await h.api.inject("/rpc/workspace/theme")).json()).toEqual({ json: {} });
  expect((await h.api.inject("/public/features")).json()).toMatchObject({
    artifactCatalog: false,
    themeSync: false,
    helpPage: false,
  });
  expect((await h.api.inject("/public/localization")).json()).toMatchObject({ locale: "ar", direction: "rtl" });
}, 30_000);
