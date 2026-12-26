import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { createFakeObjectCatalog, createFakeObjectStore } from "../../../../tests/fakes/storage-fake.ts";
import { createStorageService, SourceRequiredFailure, type StorageLimits } from "../../index.ts";

const dayMs = 86_400_000;

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000011");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000012");
const actor = { kind: "owner" as const, userId: ownerA, tenantId: tenantA, entitlement: "active" as const };

function setup(options: {
  now: () => number;
  quota?: { durableBytesCap: number; temporaryBytesCap: number };
  limits?: () => StorageLimits;
}) {
  const store = createFakeObjectStore(options.now);
  const catalog = createFakeObjectCatalog();
  let counter = 0;
  const service = createStorageService({
    store,
    catalog,
    clock: options.now,
    limits: options.limits ?? (() => ({ temporaryCopyTtlMs: dayMs, maxSignedUrlLifetimeMs: dayMs })),
    idGenerator: () => {
      counter += 1;
      return `object-key-${counter}`;
    },
    ...(options.quota === undefined ? {} : { quota: options.quota }),
  });
  return { service, store, catalog };
}

test("expires temporary copies exactly 24 hours after creation without extending for active attempts", async () => {
  let now = 10_000;
  const { service, store } = setup({ now: () => now });
  const original = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 500,
  });
  const processing = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "temporary-processing",
    sizeBytes: 100,
    nowMs: now,
  });
  now += dayMs - 1;
  const read = await service.issueReadUrl({ actor, key: processing.key, expiresInMs: 1_000 });
  expect(read.expiresAtMs).toBe(now + 1);
  now += 1;
  await expect(service.issueReadUrl({ actor, key: processing.key, expiresInMs: 1_000 })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect((await service.issueReadUrl({ actor, key: original.key, expiresInMs: 1_000 })).url).toContain(
    original.key,
  );
  expect(await service.expireTemporaryCopies()).toEqual([processing.key]);
  expect(store.deleted).toEqual([processing.key]);
  expect(await service.expireTemporaryCopies()).toEqual([]);
});

test("createProcessingCopy rejects guests, temporary sources, and unavailable originals", async () => {
  let now = 10_000;
  const { service } = setup({ now: () => now });
  const original = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 500,
  });
  const snapshot = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "published-snapshot",
    sizeBytes: 100,
  });
  await expect(
    service.createProcessingCopy({ actor: { kind: "guest" }, originalKey: snapshot.key }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "GRANT_PERMISSION_DENIED" });
  const copy = await service.createProcessingCopy({ actor, originalKey: original.key });
  const unavailable = await service
    .createProcessingCopy({ actor, originalKey: copy.key })
    .catch((e: unknown) => e);
  expect(unavailable).toBeInstanceOf(SourceRequiredFailure);
  expect(unavailable).toMatchObject({ code: "SOURCE_REQUIRED" });
  expect(unavailable instanceof Error ? unavailable.message : "").not.toContain("source");
  now += dayMs - 500;
  expect((await service.issueWriteUrl({ actor, key: copy.key, expiresInMs: 5_000 })).expiresAtMs).toBe(now + 500);
  await service.deleteObject({ actor, key: original.key });
  await expect(service.createProcessingCopy({ actor, originalKey: original.key })).rejects.toBeInstanceOf(
    SourceRequiredFailure,
  );
});

test("counts durable objects once, updates reserved bytes on write, and bounds temporary usage", async () => {
  const { service } = setup({ now: () => 10_000, quota: { durableBytesCap: 1_000, temporaryBytesCap: 200 } });
  const first = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 600,
  });
  await service.allocateObject({ tenantId: tenantA, ownerId: ownerA, class: "reusable-asset", sizeBytes: 300 });
  await expect(
    service.allocateObject({ tenantId: tenantA, ownerId: ownerA, class: "private-original", sizeBytes: 200 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "STORAGE_QUOTA_EXCEEDED" });
  await service.issueWriteUrl({ actor, key: first.key, expiresInMs: 1_000, sizeBytes: 700 });
  expect(await service.measureTenantBytes(tenantA)).toEqual({ durableBytes: 1_000, temporaryBytes: 0 });
  await expect(
    service.issueWriteUrl({ actor, key: first.key, expiresInMs: 1_000, sizeBytes: 800 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "STORAGE_QUOTA_EXCEEDED" });
  const temp = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "temporary-processing",
    sizeBytes: 150,
  });
  await expect(
    service.issueWriteUrl({ actor, key: temp.key, expiresInMs: 1_000, sizeBytes: 250 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "TEMPORARY_QUOTA_EXCEEDED" });
});

test("revokes access before physical deletion with NOT_FOUND and releases bytes only after removal", async () => {
  const now = 10_000;
  const { service, store, catalog } = setup({
    now: () => now,
    quota: { durableBytesCap: 1_000, temporaryBytesCap: 500 },
  });
  const first = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 600,
  });
  store.failNextDelete();
  await expect(service.deleteObject({ actor, key: first.key })).rejects.toThrow(
    "Object store temporarily unavailable",
  );
  expect((await catalog.get(first.key))?.deletedAtMs).toBe(now);
  expect((await catalog.get(first.key))?.physicallyDeletedAtMs).toBeUndefined();
  expect(await service.measureTenantBytes(tenantA)).toEqual({ durableBytes: 600, temporaryBytes: 0 });
  await expect(service.issueReadUrl({ actor, key: first.key, expiresInMs: 1_000 })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
});

test("sweep continues past transient delete failures and retries failed objects", async () => {
  let now = 10_000;
  const { service, store } = setup({
    now: () => now,
    quota: { durableBytesCap: 1_000, temporaryBytesCap: 500 },
  });
  const allocTemp = () =>
    service.allocateObject({
      tenantId: tenantA,
      ownerId: ownerA,
      class: "temporary-processing",
      sizeBytes: 100,
    });
  const temp1 = await allocTemp();
  const temp2 = await allocTemp();
  now += dayMs;
  store.failNextDelete();
  expect(await service.expireTemporaryCopies()).toEqual([temp2.key]);
  expect(await service.expireTemporaryCopies()).toEqual([temp1.key]);
  expect(await service.measureTenantBytes(tenantA)).toEqual({ durableBytes: 0, temporaryBytes: 0 });
});

test("expires temporary copies at the TTL in effect when it is checked", async () => {
  let now = 10_000;
  let limits = { temporaryCopyTtlMs: 3_600_000, maxSignedUrlLifetimeMs: dayMs };
  const { service } = setup({ now: () => now, limits: () => limits });
  const copy = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "temporary-processing",
    sizeBytes: 100,
  });
  now += 60_000;
  expect((await service.issueReadUrl({ actor, key: copy.key, expiresInMs: dayMs })).expiresAtMs).toBe(
    10_000 + 3_600_000,
  );
  expect(await service.expireTemporaryCopies()).toEqual([]);
  limits = { ...limits, temporaryCopyTtlMs: 60_000 };
  expect(await service.expireTemporaryCopies()).toEqual([copy.key]);
});

test("refuses signed URLs that outlive the injected lifetime", async () => {
  const { service } = setup({
    now: () => 10_000,
    limits: () => ({ temporaryCopyTtlMs: dayMs, maxSignedUrlLifetimeMs: 120_000 }),
  });
  const original = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 10,
  });
  expect((await service.issueReadUrl({ actor, key: original.key, expiresInMs: 120_000 })).expiresAtMs).toBe(
    130_000,
  );
  await expect(service.issueReadUrl({ actor, key: original.key, expiresInMs: 120_001 })).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    fields: ["expiresInMs"],
  });
});
