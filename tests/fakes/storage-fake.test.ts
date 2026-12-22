import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { objectKeySchema } from "@acme/storage";
import { expect, test } from "vitest";
import { createFakeObjectCatalog, createFakeObjectStore } from "./storage-fake.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000305");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000306");

test("preserves original deletion timestamps and simulates transient delete failure", async () => {
  const catalog = createFakeObjectCatalog();
  const store = createFakeObjectStore(() => 500);
  const key = objectKeySchema.parse(`${tenantA}/private-original/fake-key-1`);
  await catalog.put({
    key,
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 4,
    createdAtMs: 100,
  });
  await catalog.markDeleted(key, 200);
  await catalog.markDeleted(key, 999);
  expect((await catalog.get(key))?.deletedAtMs).toBe(200);
  await catalog.markPhysicallyDeleted(key, 300);
  expect((await catalog.get(key))?.physicallyDeletedAtMs).toBe(300);

  await store.put(key, new Uint8Array([1, 2, 3, 4]));
  expect(await store.head(key)).toEqual({ sizeBytes: 4 });
  store.failNextDelete();
  await expect(store.delete(key)).rejects.toThrow("Object store temporarily unavailable");
  expect(await store.head(key)).toEqual({ sizeBytes: 4 });
  await store.delete(key);
  expect(await store.head(key)).toBeUndefined();
});
