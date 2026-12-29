import type { UserId } from "@acme/ids";
import { expect, test } from "vitest";
import {
  baseConfigSettings,
  createConfigTestHarness,
  maxFactorAge,
  publishConfig,
  staffClerk,
  type ConfigTestHarness,
} from "./config-routes-harness.ts";

const harnessStart = Date.parse("2026-12-28T10:00:00.000Z");

const readGrantRecords = (h: ConfigTestHarness, userId: UserId) =>
  h.withOperations(async (tx) => ({
    grants: await tx.execute("SELECT permission FROM app.staff_grants WHERE user_id = $1 ORDER BY permission", [
      userId,
    ]),
    audit: await tx.execute(
      "SELECT permission, action, reason, changed_at FROM app.staff_grant_audit WHERE user_id = $1 ORDER BY changed_at, action, permission",
      [userId],
    ),
  }));

test("exposes the default second-factor age limit and the shared fixture settings", () => {
  expect(maxFactorAge).toBe(900);
  expect(baseConfigSettings).toEqual({
    appName: "LiveBrand",
    artifactTypes: [{ key: "slides", label: "Presentations", available: true }],
  });
  expect([staffClerk("auditor").subject, staffClerk("auditor", 4).subject]).toEqual([
    "user_auditor",
    "user_auditor",
  ]);
});

test("signs each staff identity in to one account and records grant changes at the harness clock", async () => {
  const [owner, other] = [staffClerk("owner"), staffClerk("other")];
  const h = await createConfigTestHarness(owner, other);
  const ownerId = await h.signIn(owner);
  expect(await h.signIn(owner)).toBe(ownerId);
  expect(await h.signIn(other)).not.toBe(ownerId);
  await h.grant(ownerId, "config:history", "config:publish");
  h.setAgeSeconds(45);
  await h.revoke(ownerId, "config:publish");
  const changedAt = (seconds: number) => new Date(harnessStart + seconds * 1_000);
  const reason = "Config route test";
  expect(await readGrantRecords(h, ownerId)).toEqual({
    grants: [{ permission: "config:history" }],
    audit: [
      { permission: "config:history", action: "grant", reason, changed_at: changedAt(0) },
      { permission: "config:publish", action: "grant", reason, changed_at: changedAt(0) },
      { permission: "config:publish", action: "revoke", reason, changed_at: changedAt(45) },
    ],
  });
}, 30_000);

test("routes publishes to the mounted API at the session age the harness sets", async () => {
  const publisher = staffClerk("publisher");
  const h = await createConfigTestHarness(publisher);
  await h.grant(await h.signIn(publisher), "config:publish");
  const payload = { expectedVersion: 0, idempotencyKey: "harness-age", settings: baseConfigSettings };
  h.setAgeSeconds(maxFactorAge + 1);
  const stale = await publishConfig(h, publisher.workspaceToken, payload, "req-harness-stale");
  expect([stale.statusCode, stale.headers["cache-control"]]).toEqual([403, "no-store"]);
  h.setAgeSeconds(maxFactorAge);
  const fresh = await publishConfig(h, publisher.workspaceToken, payload);
  expect([fresh.statusCode, fresh.json()]).toEqual([
    200,
    expect.objectContaining({ status: "delivered", resultingVersion: 1 }),
  ]);
  const unmounted = await h.missing({ method: "POST", url: "/internal/config/publish", token: "any", payload });
  expect(unmounted.statusCode).toBe(404);
  expect((await h.api.inject("/public/branding")).json()).toMatchObject({ appName: "LiveBrand" });
}, 30_000);
