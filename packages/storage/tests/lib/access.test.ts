import type { ActorContext, ArtifactTarget, ShareGrant } from "@acme/authz";
import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { createFakeObjectCatalog, createFakeObjectStore } from "../../../../tests/fakes/storage-fake.ts";
import { createStorageService, objectKeySchema } from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000002");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000003");
const ownerB = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000004");
const artifactId = artifactIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");

const ownerActor: ActorContext = {
  kind: "owner",
  userId: ownerA,
  tenantId: tenantA,
  entitlement: "active",
};

function grant(overrides: Partial<ShareGrant> = {}): ShareGrant {
  return {
    artifactId,
    revoked: false,
    expiresAtMs: null,
    permissions: { view: true, comment: false, download: false },
    ...overrides,
  };
}

function target(overrides: Partial<ArtifactTarget> = {}): ArtifactTarget {
  return {
    id: artifactId,
    tenantId: tenantA,
    ownerId: ownerA,
    ownerAccountStatus: "active",
    hasPublishedRevision: true,
    ...overrides,
  };
}

function serviceWith(keyIds = ["alpha-key", "beta-key"]) {
  const store = createFakeObjectStore(() => 1_000);
  const catalog = createFakeObjectCatalog();
  let index = 0;
  const service = createStorageService({
    store,
    catalog,
    limits: () => ({ temporaryCopyTtlMs: 86_400_000, maxSignedUrlLifetimeMs: 86_400_000 }),
    clock: () => 1_000,
    idGenerator: () => {
      const id = keyIds[index] ?? "unexpected";
      index += 1;
      return id;
    },
  });
  return { service, store, catalog };
}

test("assigns opaque tenant-scoped keys and distinct keys for replacements", async () => {
  const { service } = serviceWith();
  const original = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 128,
  });
  const replacement = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 128,
  });
  expect(original.key).toBe(`${tenantA}/private-original/alpha-key`);
  expect(replacement.key).toBe(`${tenantA}/private-original/beta-key`);
  expect(objectKeySchema.safeParse(original.key).success).toBe(true);
});

test("issues signed read to the owner and denies cross-tenant, non-owner, and missing context", async () => {
  const { service, store } = serviceWith();
  const record = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 64,
  });
  const signed = await service.issueReadUrl({ actor: ownerActor, key: record.key, expiresInMs: 3_000 });
  expect(signed.url).toContain(record.key);
  expect(signed.expiresAtMs).toBe(4_000);
  await expect(
    service.issueReadUrl({
      actor: { kind: "owner", userId: ownerB, tenantId: tenantB, entitlement: "active" },
      key: record.key,
      expiresInMs: 3_000,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "TENANT_MISMATCH" });
  await expect(
    service.issueReadUrl({
      actor: { kind: "owner", userId: ownerB, tenantId: tenantA, entitlement: "active" },
      key: record.key,
      expiresInMs: 3_000,
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "NOT_OWNER" });
  await expect(service.issueReadUrl({ key: record.key, expiresInMs: 3_000 })).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "MISSING_CONTEXT",
  });
  expect(store.signedReads).toEqual([{ key: record.key, expiresInMs: 3_000 }]);
});

test("expired entitlement lets owners read and delete but denies writes", async () => {
  const { service } = serviceWith();
  const record = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 64,
  });
  const expired: ActorContext = {
    kind: "owner",
    userId: ownerA,
    tenantId: tenantA,
    entitlement: "expired",
  };
  expect((await service.issueReadUrl({ actor: expired, key: record.key, expiresInMs: 1_000 })).expiresAtMs).toBe(
    2_000,
  );
  await expect(
    service.issueWriteUrl({ actor: expired, key: record.key, expiresInMs: 1_000 }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "ENTITLEMENT_EXPIRED",
  });
  await expect(service.deleteObject({ actor: expired, key: record.key })).resolves.toBeUndefined();
});

test("guest reads recheck the active share grant and exclude private originals", async () => {
  const store = createFakeObjectStore(() => 1_000);
  const catalog = createFakeObjectCatalog();
  let currentGrant: ShareGrant | undefined = grant();
  let checks = 0;
  const service = createStorageService({
    store,
    catalog,
    limits: () => ({ temporaryCopyTtlMs: 86_400_000, maxSignedUrlLifetimeMs: 86_400_000 }),
    clock: () => 1_000,
    resolveGuestContext: () => {
      checks += 1;
      return Promise.resolve({ grant: currentGrant, target: target() });
    },
  });
  const alloc = (cls: "published-snapshot" | "private-original") =>
    service.allocateObject({ tenantId: tenantA, ownerId: ownerA, class: cls, artifactId, sizeBytes: 64 });
  const snapshot = await alloc("published-snapshot");
  const original = await alloc("private-original");
  const guest: ActorContext = { kind: "guest" };
  expect((await service.issueReadUrl({ actor: guest, key: snapshot.key, expiresInMs: 1_000 })).expiresAtMs).toBe(
    2_000,
  );
  await expect(
    service.issueReadUrl({ actor: guest, key: original.key, expiresInMs: 1_000 }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "GRANT_PERMISSION_DENIED",
  });
  currentGrant = grant({ revoked: true });
  await expect(
    service.issueReadUrl({ actor: guest, key: snapshot.key, expiresInMs: 1_000 }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "GRANT_REVOKED",
  });
  expect(checks).toBe(3);
  expect(store.signedReads).toHaveLength(1);
});

test("guest reads fail closed when no grant or grant resolver exists", async () => {
  const { service, store, catalog } = serviceWith(["pub-key-1"]);
  const snapshot = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "published-snapshot",
    artifactId,
    sizeBytes: 64,
  });
  const guest: ActorContext = { kind: "guest" };
  await expect(
    service.issueReadUrl({ actor: guest, key: snapshot.key, expiresInMs: 1_000 }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "GRANT_REQUIRED",
  });
  const emptyResolver = createStorageService({
    store,
    catalog,
    limits: () => ({ temporaryCopyTtlMs: 86_400_000, maxSignedUrlLifetimeMs: 86_400_000 }),
    clock: () => 1_000,
    resolveGuestContext: () => Promise.resolve(undefined),
  });
  await expect(
    emptyResolver.issueReadUrl({ actor: guest, key: snapshot.key, expiresInMs: 1_000 }),
  ).rejects.toMatchObject({ code: "FORBIDDEN", reason: "GRANT_REQUIRED" });
  expect(store.signedReads).toHaveLength(0);
});

test("guest grants cannot write, delete, or access objects for a different artifact", async () => {
  const store = createFakeObjectStore(() => 1_000);
  const catalog = createFakeObjectCatalog();
  const otherArtifactId = artifactIdSchema.parse("0199f0c0-0000-7000-8000-000000000099");
  const service = createStorageService({
    store,
    catalog,
    limits: () => ({ temporaryCopyTtlMs: 86_400_000, maxSignedUrlLifetimeMs: 86_400_000 }),
    clock: () => 1_000,
    resolveGuestContext: () => Promise.resolve({ grant: grant(), target: target() }),
  });
  const snapshot = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "published-snapshot",
    artifactId,
    sizeBytes: 64,
  });
  const other = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "published-snapshot",
    artifactId: otherArtifactId,
    sizeBytes: 64,
  });
  const guest: ActorContext = { kind: "guest" };
  const permissionDenied = { code: "FORBIDDEN", reason: "GRANT_PERMISSION_DENIED" };
  await expect(
    service.issueWriteUrl({ actor: guest, key: snapshot.key, expiresInMs: 1_000 }),
  ).rejects.toMatchObject(permissionDenied);
  await expect(service.deleteObject({ actor: guest, key: snapshot.key })).rejects.toMatchObject(permissionDenied);
  await expect(service.issueReadUrl({ actor: guest, key: other.key, expiresInMs: 1_000 })).rejects.toMatchObject({
    code: "FORBIDDEN",
    reason: "GRANT_REQUIRED",
  });
});

test("rejects invalid signed lifetimes and unknown object keys", async () => {
  const { service, store } = serviceWith();
  const missingKey = objectKeySchema.parse(`${tenantA}/private-original/missing-key`);
  await expect(
    service.issueReadUrl({ actor: ownerActor, key: missingKey, expiresInMs: 1_000 }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  const record = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 16,
  });
  await expect(service.issueReadUrl({ actor: ownerActor, key: record.key, expiresInMs: 0 })).rejects.toMatchObject(
    {
      code: "VALIDATION_ERROR",
      fields: ["expiresInMs"],
    },
  );
  expect(store.signedReads).toHaveLength(0);
});
