import { safeFetch } from "@acme/http";
import { tenantIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { createFakeR2Server } from "../../../../tests/fakes/r2-bucket-server.ts";
import {
  allocateObjectKey,
  createR2ConditionalObject,
  createR2ObjectStore,
  parseObjectBucketBindings,
} from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000901");
const keyA = allocateObjectKey(tenantA, "private-original", () => "r2-object-a1");
const tenantCredentials = { accessKeyId: "tenant-objects-key", secretAccessKey: "tenant-objects-secret" };
const settingsCredentials = { accessKeyId: "settings-copy-key", secretAccessKey: "settings-copy-secret" };
let nowMs = Date.UTC(2026, 11, 25, 9, 0, 0);
const clock = () => nowMs;
const server = createFakeR2Server({
  now: clock,
  buckets: [
    { name: "tenant-objects", credentials: tenantCredentials },
    { name: "public-settings", credentials: settingsCredentials },
  ],
});
const r2 = {
  deadlineMs: 5_000,
  maxAttempts: 1,
  http: { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 10, maxBackoffMs: 20 },
};
const once = { deadlineMs: 5_000, maxAttempts: 1 } as const;
afterEach(async () => {
  await server.close();
  nowMs = Date.UTC(2026, 11, 25, 9, 0, 0);
});

async function storeFor(bucket: string, credentials: typeof tenantCredentials) {
  const endpoint = await server.start();
  return createR2ObjectStore({ ...r2, binding: { endpoint, bucket, credentials }, clock });
}

test("writes, reads back and deletes a private object through signed access only", async () => {
  const store = await storeFor("tenant-objects", tenantCredentials);
  const write = await store.signWrite(keyA, 60_000);
  expect(write.expiresAtMs).toBe(nowMs + 60_000);
  const put = await safeFetch(write.url, { ...once, method: "PUT", body: new Uint8Array([1, 2, 3]), raw: true });
  expect(put.isOk()).toBe(true);
  expect(await store.head(keyA)).toEqual({ sizeBytes: 3 });

  const read = await safeFetch((await store.signRead(keyA, 60_000)).url, { ...once, raw: true });
  expect(read.isOk() ? [...read.value.bytes] : undefined).toEqual([1, 2, 3]);
  const unsigned = await safeFetch(`${server.endpoint}/tenant-objects/${keyA}`, { ...once, raw: true });
  expect(unsigned.isErr() && unsigned.error._tag === "UpstreamFailure" ? unsigned.error.status : 0).toBe(403);

  await store.delete(keyA);
  expect(await store.head(keyA)).toBeUndefined();
  expect(server.objectKeys("tenant-objects")).toEqual([]);
});

test("rejects a signed read once its lifetime lapses on the injected clock", async () => {
  const store = await storeFor("tenant-objects", tenantCredentials);
  await store.put(keyA, new Uint8Array([4]));
  const read = await store.signRead(keyA, 1_500);
  expect(read.expiresAtMs).toBe(nowMs + 1_000);
  nowMs += 1_000;
  const expired = await safeFetch(read.url, { ...once, raw: true });
  expect(expired.isErr() && expired.error._tag === "UpstreamFailure" ? expired.error.status : 0).toBe(403);
});

test("settings credentials cannot read, write or delete tenant objects", async () => {
  const tenantStore = await storeFor("tenant-objects", tenantCredentials);
  await tenantStore.put(keyA, new Uint8Array([5, 6]));
  const crossed = createR2ObjectStore({
    ...r2,
    binding: { endpoint: server.endpoint, bucket: "tenant-objects", credentials: settingsCredentials },
    clock,
  });
  const read = await safeFetch((await crossed.signRead(keyA, 60_000)).url, { ...once, raw: true });
  expect(read.isErr() && read.error._tag === "UpstreamFailure" ? read.error.status : 0).toBe(403);
  await expect(crossed.head(keyA)).rejects.toMatchObject({ code: "UPSTREAM_ERROR", status: 403 });
  await expect(crossed.put(keyA, new Uint8Array([9]))).rejects.toMatchObject({ status: 403 });
  await expect(crossed.delete(keyA)).rejects.toMatchObject({ status: 403 });
  expect(await tenantStore.head(keyA)).toEqual({ sizeBytes: 2 });
});

test("provider failures surface as typed errors without the signed URL", async () => {
  const store = await storeFor("tenant-objects", tenantCredentials);
  server.failNext("DELETE", 503);
  const failure: unknown = await store.delete(keyA).catch((error: unknown) => error);
  expect(failure).toMatchObject({ code: "UPSTREAM_ERROR", status: 503 });
  expect(`${String(failure)} ${JSON.stringify(failure)}`).not.toMatch(/X-Amz|tenant-objects-key|127\.0\.0\.1/u);
});

test("validates both bindings and refuses a tenant-object binding that shares settings access", () => {
  const settings = {
    endpoint: "https://acct.r2.cloudflarestorage.com/",
    bucket: "public-settings",
    credentials: settingsCredentials,
  };
  const tenant = { ...settings, bucket: "tenant-objects", credentials: tenantCredentials };
  const origin = "https://acct.r2.cloudflarestorage.com";
  expect(parseObjectBucketBindings({ tenant, settings })).toEqual({
    tenant: { ...tenant, endpoint: origin },
    settings: { ...settings, endpoint: origin },
  });
  const shared = "Tenant objects need their own bucket and credentials";
  expect(() =>
    parseObjectBucketBindings({ tenant: { ...tenant, credentials: settingsCredentials }, settings }),
  ).toThrow(shared);
  expect(() => parseObjectBucketBindings({ tenant: { ...tenant, bucket: "public-settings" }, settings })).toThrow(
    shared,
  );
  expect(() =>
    parseObjectBucketBindings({
      tenant: { ...tenant, endpoint: "http://acct.example.com" },
      settings: { ...settings, bucket: "A" },
    }),
  ).toThrow("Invalid object bucket bindings. Fields: tenant.endpoint, settings.bucket");
});

test("retries a read within the R2 budget and gives a conditional write one attempt", async () => {
  const endpoint = await server.start();
  const binding = { endpoint, bucket: "public-settings", credentials: settingsCredentials };
  const copy = createR2ConditionalObject({ ...r2, maxAttempts: 2, binding, clock, key: "public-settings.json" });
  server.failNext("PUT", 503);
  await expect(copy.put("{}", { ifNoneMatch: "*" })).rejects.toMatchObject({
    code: "UPSTREAM_ERROR",
    status: 503,
  });
  expect(await copy.put("{}", { ifNoneMatch: "*" })).toBe("written");
  server.failNext("GET", 503);
  expect((await copy.get())?.body).toBe("{}");
  expect(server.requests.map((request) => `${request.method} ${request.status}`)).toEqual([
    "PUT 503",
    "PUT 200",
    "GET 503",
    "GET 200",
  ]);
});

test("reads within the R2 attempts even when the process budget allows more", async () => {
  const endpoint = await server.start();
  const binding = { endpoint, bucket: "public-settings", credentials: settingsCredentials };
  const copy = createR2ConditionalObject({ ...r2, maxAttempts: 1, binding, clock, key: "public-settings.json" });
  expect(await copy.put("{}", { ifNoneMatch: "*" })).toBe("written");
  server.failNext("GET", 503);
  await expect(copy.get()).rejects.toMatchObject({ code: "UPSTREAM_ERROR", status: 503 });
  expect(server.requests.filter((request) => request.method === "GET")).toHaveLength(1);
});

test("gives up on an R2 call at the R2 deadline", async () => {
  const slow = createLocalHttpServerHarness();
  const endpoint = await slow.start((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { "content-length": "0" });
      res.end();
    }, 300);
  });
  try {
    const store = createR2ObjectStore({
      ...r2,
      deadlineMs: 50,
      binding: { endpoint, bucket: "tenant-objects", credentials: tenantCredentials },
      clock,
    });
    await expect(store.head(keyA)).rejects.toMatchObject({ code: "TIMEOUT", deadlineMs: 50 });
  } finally {
    await slow.close();
  }
});
