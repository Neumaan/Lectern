import type { ActorContext } from "@acme/authz";
import { safeFetch } from "@acme/http";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { afterEach, expect, test } from "vitest";
import { createR2ObjectStore, createStorageService, type ObjectStore } from "../../index.ts";
import { createFakeR2Server } from "../../../../tests/fakes/r2-bucket-server.ts";
import { createFakeObjectCatalog } from "../../../../tests/fakes/storage-fake.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000911");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000912");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000913");
const ownerB = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000914");
const owner = (userId: typeof ownerA, tenantId: typeof tenantA): ActorContext => ({
  kind: "owner",
  userId,
  tenantId,
  entitlement: "active",
});
const credentials = { accessKeyId: "tenant-objects-key", secretAccessKey: "tenant-objects-secret" };
const startMs = Date.UTC(2026, 11, 25, 10, 0, 0);
const dayMs = 86_400_000;
const r2Budget = {
  deadlineMs: 5_000,
  maxAttempts: 1,
  http: { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 10, maxBackoffMs: 20 },
};
const once = { deadlineMs: 5_000, maxAttempts: 1 } as const;

let nowMs = startMs;
const server = createFakeR2Server({ now: () => nowMs, buckets: [{ name: "tenant-objects", credentials }] });
afterEach(async () => {
  await server.close();
  nowMs = startMs;
});

async function setup() {
  const endpoint = await server.start();
  const r2 = createR2ObjectStore({
    ...r2Budget,
    binding: { endpoint, bucket: "tenant-objects", credentials },
    clock: () => nowMs,
  });
  const signed: string[] = [];
  const store: ObjectStore = {
    ...r2,
    signRead: (key, ms) => (signed.push(key), r2.signRead(key, ms)),
    signWrite: (key, ms) => (signed.push(key), r2.signWrite(key, ms)),
  };
  const lines: string[] = [];
  const logger = createLogger({ write: (line: string) => void lines.push(line) });
  const ids = ["contract-original-1", "contract-replace-2", "contract-tempcopy-3"];
  const service = createStorageService({
    store,
    catalog: createFakeObjectCatalog(),
    clock: () => nowMs,
    limits: () => ({ temporaryCopyTtlMs: dayMs, maxSignedUrlLifetimeMs: dayMs }),
    idGenerator: () => ids.shift() ?? "contract-exhausted",
    logger,
  });
  return { service, signed, lines };
}

async function upload(url: string, bytes: number[]) {
  return safeFetch(url, { ...once, method: "PUT", body: new Uint8Array(bytes), raw: true });
}

async function download(url: string) {
  const result = await safeFetch(url, { ...once, raw: true });
  return result.isOk()
    ? [...result.value.bytes]
    : result.error._tag === "UpstreamFailure"
      ? result.error.status
      : -1;
}

test("writes, reads back, replaces under a fresh key and deletes a private original", async () => {
  const { service } = await setup();
  const actor = owner(ownerA, tenantA);
  const original = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 3,
  });
  expect(original.key).toBe(`${tenantA}/private-original/contract-original-1`);
  await upload((await service.issueWriteUrl({ actor, key: original.key, expiresInMs: 60_000 })).url, [1, 2, 3]);
  const staleRead = await service.issueReadUrl({ actor, key: original.key, expiresInMs: 60_000 });
  expect(await download(staleRead.url)).toEqual([1, 2, 3]);
  await expect(service.issueWriteUrl({ actor, key: original.key, expiresInMs: 60_000 })).rejects.toMatchObject({
    reason: "OBJECT_IMMUTABLE",
  });

  const replacement = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 2,
  });
  expect(replacement.key).toBe(`${tenantA}/private-original/contract-replace-2`);
  await upload((await service.issueWriteUrl({ actor, key: replacement.key, expiresInMs: 60_000 })).url, [8, 9]);
  await service.deleteObject({ actor, key: original.key });

  expect(await download(staleRead.url)).toBe(404);
  await expect(service.issueReadUrl({ actor, key: original.key, expiresInMs: 60_000 })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(
    await download((await service.issueReadUrl({ actor, key: replacement.key, expiresInMs: 60_000 })).url),
  ).toEqual([8, 9]);
  expect(server.objectKeys("tenant-objects")).toEqual([replacement.key]);
});

test("denied callers receive no signed access and reach no provider", async () => {
  const { service, signed } = await setup();
  const record = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 1,
  });
  const denied = [undefined, owner(ownerB, tenantB), owner(ownerB, tenantA), { kind: "guest" as const }];
  for (const actor of denied) {
    await expect(service.issueReadUrl({ actor, key: record.key, expiresInMs: 60_000 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.issueWriteUrl({ actor, key: record.key, expiresInMs: 60_000 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  }
  expect(signed).toEqual([]);
  expect(server.requests).toEqual([]);
});

test("expires a processing copy after 24 hours, retries a failed cleanup and logs no signed URL", async () => {
  const { service, lines } = await setup();
  const actor = owner(ownerA, tenantA);
  const original = await service.allocateObject({
    tenantId: tenantA,
    ownerId: ownerA,
    class: "private-original",
    sizeBytes: 1,
  });
  await upload((await service.issueWriteUrl({ actor, key: original.key, expiresInMs: 60_000 })).url, [7]);
  const copy = await service.createProcessingCopy({ actor, originalKey: original.key });
  await upload((await service.issueWriteUrl({ actor, key: copy.key, expiresInMs: 60_000 })).url, [7]);

  nowMs = startMs + dayMs;
  server.failNext("DELETE", 503);
  expect(await service.expireTemporaryCopies()).toEqual([]);
  await expect(service.issueReadUrl({ actor, key: copy.key, expiresInMs: 60_000 })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await service.expireTemporaryCopies()).toEqual([copy.key]);
  expect(server.objectKeys("tenant-objects")).toEqual([original.key]);

  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain(`"key":"${copy.key}","errCode":"UpstreamFailure"`);
  expect(lines.join("")).not.toMatch(/X-Amz|https?:\/\/|tenant-objects-/u);
});
