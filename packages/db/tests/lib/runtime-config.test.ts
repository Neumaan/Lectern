import { billingCatalogFor, retainsBillingKeys, defaultProductSettings as baseSettings } from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  ConfigConflictFailure,
  StaleWriteFailure,
  getActiveConfigEnvelope,
  getConfigVersion,
  listConfigHistory,
  markConfigReceiptsDelivered,
  publishConfigVersion,
  rollbackConfigVersion,
  type Database,
} from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000b2");
const actor = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
async function setupDb(): Promise<Database> {
  const db = await createMigratedPgliteDatabase();
  onTestFinished(() => db.close());
  return db;
}

const author = { tenantId: tenantA, actorId: actor };
const catalog = billingCatalogFor(baseSettings);
const publish = (db: Database, expectedVersion: number, idempotencyKey: string, settings = baseSettings) =>
  db.withTenant(tenantA, (tx) =>
    publishConfigVersion(tx, { ...author, expectedVersion, idempotencyKey, settings }, retainsBillingKeys),
  );

test("hiding offers preserves their keys across publication and rollback", async () => {
  const db = await setupDb();
  const missing = { ...baseSettings, billing: { ...catalog, packs: [] } };
  await expect(publish(db, 0, "remove", missing)).rejects.toBeInstanceOf(ValidationFailure);
  await publish(db, 0, "initial");
  const plans = catalog.plans.map((plan) => ({ ...plan, visible: false }));
  const packs = catalog.packs.map((pack) => ({ ...pack, visible: false }));
  const [first] = packs;
  if (!first) throw new Error("Expected a draft pack");
  const billing = { ...catalog, plans, packs: [...packs, { ...first, key: "extra", visible: true }] };
  await publish(db, 1, "hide", { ...baseSettings, billing });
  for (const edit of [{ ...billing, plans: [] }, { ...billing, packs }, undefined]) {
    const attempt = publish(db, 2, "drop", { ...baseSettings, billing: edit });
    await expect(attempt).rejects.toBeInstanceOf(ValidationFailure);
  }
  const restore = {
    ...author,
    expectedVersion: 2,
    sourceVersion: 1,
    idempotencyKey: "rb",
    reason: "Restore offers",
  };
  await expect(
    db.withTenant(tenantA, (tx) => rollbackConfigVersion(tx, restore, retainsBillingKeys)),
  ).rejects.toBeInstanceOf(ValidationFailure);
  const history = await db.withTenant(tenantA, (tx) => listConfigHistory(tx, tenantA));
  expect(history.versions[0]?.settings.billing).toEqual(billing);
  expect([history.activeVersion, history.audit.length]).toEqual([2, 2]);
}, 30000);

test("publishes atomically and handles replay, conflicts, concurrent duplicates, and stale writes", async () => {
  const db = await setupDb();
  const [first, duplicate] = await Promise.all([publish(db, 0, "pub-1"), publish(db, 0, "pub-1")]);
  expect([first.resultingVersion, duplicate.resultingVersion]).toEqual([1, 1]);
  expect([first.replayed, duplicate.replayed].sort((a, b) => Number(a) - Number(b))).toEqual([false, true]);
  await expect(publish(db, 0, "pub-1", { ...baseSettings, appName: "Changed" })).rejects.toBeInstanceOf(
    ConfigConflictFailure,
  );
  await expect(publish(db, 0, "pub-stale", { ...baseSettings, appName: "Stale" })).rejects.toBeInstanceOf(
    StaleWriteFailure,
  );
  await db.withTenant(tenantA, (tx) => markConfigReceiptsDelivered(tx, tenantA, 1));
  const history = await db.withTenant(tenantA, (tx) => listConfigHistory(tx, tenantA));
  expect([history.activeVersion, history.versions.length, history.audit.length]).toEqual([1, 1, 1]);
  expect(await db.withTenant(tenantB, (tx) => getActiveConfigEnvelope(tx, tenantB))).toBeUndefined();
}, 30_000);

test("rolls back as a new immutable version while preserving pinned versions", async () => {
  const db = await setupDb();
  expect((await publish(db, 0, "k1")).resultingVersion).toBe(1);
  expect(
    (
      await publish(db, 1, "k2", {
        appName: "NewBrand",
        artifactTypes: [{ key: "slides", label: "Presentations", available: false }],
        theme: { light: { background: "#EEF2FF" } },
      })
    ).resultingVersion,
  ).toBe(2);
  const rbInput = {
    tenantId: tenantA,
    actorId: actor,
    expectedVersion: 2,
    sourceVersion: 1,
    idempotencyKey: "rb-1",
    reason: "Restore initial branding",
  };
  const v3 = await db.withTenant(tenantA, (tx) => rollbackConfigVersion(tx, rbInput, retainsBillingKeys));
  const v3Replay = await db.withTenant(tenantA, (tx) => rollbackConfigVersion(tx, rbInput, retainsBillingKeys));
  expect([v3.resultingVersion, v3.sourceVersion, v3.envelope.settings.appName]).toEqual([3, 1, "Lectern"]);
  expect([v3Replay.replayed, v3Replay.resultingVersion]).toEqual([true, 3]);
  expect((await db.withTenant(tenantA, (tx) => getConfigVersion(tx, tenantA, 2)))?.settings.appName).toBe(
    "NewBrand",
  );
  expect((await db.withTenant(tenantA, (tx) => getActiveConfigEnvelope(tx, tenantA)))?.settingsVersion).toBe(3);
  const history = await db.withTenant(tenantA, (tx) => listConfigHistory(tx, tenantA));
  expect(history.audit[0]).toMatchObject({
    action: "rollback",
    sourceVersion: 1,
    reason: "Restore initial branding",
  });
}, 30_000);
