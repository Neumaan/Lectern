import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { createFakeObjectCatalog, createFakeObjectStore } from "../../../../tests/fakes/storage-fake.ts";
import { createStorageService } from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000303");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000304");
const actor = { kind: "owner" as const, userId: ownerA, tenantId: tenantA, entitlement: "active" as const };

test("rejects negative sizes and refuses issuing write URLs over an existing immutable object", async () => {
  const store = createFakeObjectStore(() => 1_000);
  const catalog = createFakeObjectCatalog();
  const service = createStorageService({
    store,
    catalog,
    clock: () => 1_000,
    idGenerator: () => "immutable-1",
    limits: () => ({ temporaryCopyTtlMs: 86_400_000, maxSignedUrlLifetimeMs: 86_400_000 }),
  });
  await expect(
    service.allocateObject({ tenantId: tenantA, ownerId: ownerA, class: "private-original", sizeBytes: -1 }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["sizeBytes"] });

  const record = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 32,
  });
  await store.put(record.key, new Uint8Array([1, 2, 3]));
  await expect(service.issueWriteUrl({ actor, key: record.key, expiresInMs: 1_000 })).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "OBJECT_IMMUTABLE",
  });
});
