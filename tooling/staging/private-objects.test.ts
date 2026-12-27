import { tenantIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { createFakeR2Server } from "../../tests/fakes/r2-bucket-server.ts";
import {
  MAX_EXERCISE_REQUESTS,
  readExerciseBindings,
  readExerciseBudget,
  runPrivateObjectExercise,
  syntheticTenantId,
} from "./private-objects.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000921");
const tenantCredentials = { accessKeyId: "tenant-objects-key", secretAccessKey: "tenant-objects-secret" };
const settingsCredentials = { accessKeyId: "settings-copy-key", secretAccessKey: "settings-copy-secret" };
const nowMs = Date.UTC(2026, 11, 25, 11, 0, 0);
const server = createFakeR2Server({
  now: () => nowMs,
  buckets: [
    { name: "tenant-objects", credentials: tenantCredentials },
    { name: "public-settings", credentials: settingsCredentials },
  ],
});
afterEach(() => server.close());

async function exercise() {
  const endpoint = await server.start();
  const ids = ["exercise-object-1", "exercise-object-2"];
  return runPrivateObjectExercise({
    tenant: { endpoint, bucket: "tenant-objects", credentials: tenantCredentials },
    settings: { endpoint, bucket: "public-settings", credentials: settingsCredentials },
    budget: readExerciseBudget({}),
    tenantId,
    clock: () => nowMs,
    idGenerator: () => ids.shift() ?? "exercise-exhausted",
  });
}

test("passes every private-object step with bounded calls and leaves no synthetic object", async () => {
  expect(await exercise()).toEqual({ passed: true, cleanedUp: true });
  expect(server.requests.map(({ method, bucket, status }) => `${method} ${bucket || "-"} ${status}`)).toEqual([
    "PUT tenant-objects 200",
    "GET tenant-objects 200",
    "GET - 403",
    "GET - 403",
    "GET - 403",
    "PUT tenant-objects 200",
    "DELETE tenant-objects 204",
    "GET tenant-objects 404",
    "GET tenant-objects 200",
    "DELETE tenant-objects 204",
    "HEAD tenant-objects 404",
    "DELETE tenant-objects 204",
    "HEAD tenant-objects 404",
    "DELETE tenant-objects 204",
    "HEAD tenant-objects 404",
  ]);
  expect(server.requests.length).toBe(MAX_EXERCISE_REQUESTS);
  expect(server.objectKeys("tenant-objects")).toEqual([]);
});

test("reports the failed step and still removes every synthetic object", async () => {
  server.failNext("PUT", 500, 1);
  expect(await exercise()).toEqual({ passed: false, failedStep: "replacement", cleanedUp: true });
  expect(server.objectKeys("tenant-objects")).toEqual([]);
  expect(server.requests.length).toBeLessThanOrEqual(MAX_EXERCISE_REQUESTS);
});

test("reports a cleanup that could not finish", async () => {
  server.failNext("DELETE", 503, 2);
  expect(await exercise()).toEqual({ passed: true, cleanedUp: false });
});

test("reads isolated bindings from the environment and refuses shared settings access", () => {
  const env = {
    TENANT_OBJECTS_R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
    TENANT_OBJECTS_R2_BUCKET: "tenant-objects",
    TENANT_OBJECTS_R2_ACCESS_KEY_ID: "tenant-objects-key",
    TENANT_OBJECTS_R2_SECRET_ACCESS_KEY: "tenant-objects-secret",
    PUBLIC_SETTINGS_R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
    PUBLIC_SETTINGS_R2_BUCKET: "public-settings",
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: "settings-copy-key",
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: "settings-copy-secret",
  };
  expect(readExerciseBindings(env).settings).toEqual({
    endpoint: "https://acct.r2.cloudflarestorage.com",
    bucket: "public-settings",
    credentials: settingsCredentials,
  });
  expect(() => readExerciseBindings({ ...env, TENANT_OBJECTS_R2_ACCESS_KEY_ID: "settings-copy-key" })).toThrow(
    "Tenant objects need their own bucket and credentials",
  );
});

test("derives a version 7 synthetic Tenant from the clock and random bytes", () => {
  expect(syntheticTenantId(0x0199f0c00000, new Uint8Array(10).fill(0xff))).toBe(
    "0199f0c0-0000-7fff-bfff-ffffffffffff",
  );
  expect(syntheticTenantId(0x0199f0c00000, new Uint8Array(10))).toBe("0199f0c0-0000-7000-8000-000000000000");
});

test("holds the exercise to the R2 deadline and one attempt within the process HTTP budget", () => {
  expect(readExerciseBudget({})).toEqual({
    deadlineMs: 5_000,
    maxAttempts: 1,
    baseBackoffMs: 100,
    maxBackoffMs: 2_000,
  });
  expect(readExerciseBudget({ R2_DEADLINE_MS: "2000", R2_MAX_ATTEMPTS: "3" })).toMatchObject({
    deadlineMs: 2_000,
    maxAttempts: 1,
  });
  expect(() => readExerciseBudget({ R2_DEADLINE_MS: "9000" })).toThrow(
    "Invalid R2_DEADLINE_MS. It must not exceed HTTP_DEADLINE_MS, the process HTTP budget.",
  );
  // Render and Infisical allow 3 attempts, but the exercise never calls them.
  expect(readExerciseBudget({ HTTP_MAX_ATTEMPTS: "2" })).toMatchObject({ deadlineMs: 5_000, maxAttempts: 1 });
});
