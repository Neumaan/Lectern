import { tenantIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { createFakeR2Server } from "../../tests/fakes/r2-bucket-server.ts";
import {
  MAX_EXERCISE_REQUESTS,
  readExerciseBindings,
  readExerciseBudget,
  runExerciseCommand,
  runPrivateObjectExercise,
  syntheticTenantId,
} from "./private-objects.ts";
import { captureOutput } from "./staging-fixture.ts";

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

async function exercise(budgetEnv: NodeJS.ProcessEnv = {}) {
  const endpoint = await server.start();
  const ids = ["exercise-object-1", "exercise-object-2"];
  return runPrivateObjectExercise({
    tenant: { endpoint, bucket: "tenant-objects", credentials: tenantCredentials },
    settings: { endpoint, bucket: "public-settings", credentials: settingsCredentials },
    budget: readExerciseBudget(budgetEnv),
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

test("fails readback when R2 answers with bytes other than the ones written", async () => {
  server.failNext("GET", 200);
  expect(await exercise()).toEqual({ passed: false, failedStep: "readback", cleanedUp: true });
  expect(server.objectKeys("tenant-objects")).toEqual([]);
});

test("fails readback when R2 refuses the signed read", async () => {
  server.failNext("GET", 500);
  expect(await exercise()).toEqual({ passed: false, failedStep: "readback", cleanedUp: true });
});

test("fails replacement when a deleted original can still be read", async () => {
  server.failNext("GET", 200, 1);
  expect(await exercise()).toEqual({ passed: false, failedStep: "replacement", cleanedUp: true });
});

test("fails deletion when the replacement is still present after its delete", async () => {
  // R2 acknowledges the second delete without removing the object.
  server.failNext("DELETE", 204, 1);
  expect(await exercise()).toEqual({ passed: false, failedStep: "deletion", cleanedUp: true });
  expect(server.objectKeys("tenant-objects")).toEqual([]);
});

test("reports cleanup as unfinished when R2 cannot confirm an object is gone", async () => {
  server.failNext("HEAD", 500, 1);
  expect(await exercise()).toEqual({ passed: true, cleanedUp: false });
});

test("fails the unsigned check when R2 does not answer it within the deadline", async () => {
  // The readback answers at once; the unsigned read after it is held past the R2 deadline.
  server.delayNext("GET", 0);
  server.delayNext("GET", 1_500);
  expect(await exercise({ R2_DEADLINE_MS: "500" })).toEqual({
    passed: false,
    failedStep: "unsigned-denied",
    cleanedUp: true,
  });
});

async function runCommand() {
  const endpoint = await server.start();
  const { out: printed } = captureOutput();
  const code = await runExerciseCommand(
    {
      TENANT_OBJECTS_R2_ENDPOINT: endpoint,
      TENANT_OBJECTS_R2_BUCKET: "tenant-objects",
      TENANT_OBJECTS_R2_ACCESS_KEY_ID: tenantCredentials.accessKeyId,
      TENANT_OBJECTS_R2_SECRET_ACCESS_KEY: tenantCredentials.secretAccessKey,
      PUBLIC_SETTINGS_R2_ENDPOINT: endpoint,
      PUBLIC_SETTINGS_R2_BUCKET: "public-settings",
      PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
      PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
    },
    () => nowMs,
  );
  const { tenantId, ...report } = printedReport.parse(JSON.parse(printed.join("")));
  return { code, report, clockTenant: commandTenant.test(tenantId) };
}

const printedReport = z.strictObject({
  passed: z.boolean(),
  failedStep: z.string().optional(),
  cleanedUp: z.boolean(),
  tenantId: z.string(),
});
// The synthetic Tenant starts with the clock in hex: 0x01a2acdb8f80 is 2026-12-25T11:00:00Z.
const commandTenant = /^01a2acdb-8f80-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

test("the exercise command prints a passing report for a synthetic Tenant and exits 0", async () => {
  expect(await runCommand()).toEqual({ code: 0, report: { passed: true, cleanedUp: true }, clockTenant: true });
  expect(server.objectKeys("tenant-objects")).toEqual([]);
});

test("the exercise command exits 1 when a step fails or cleanup cannot finish", async () => {
  server.failNext("PUT", 500);
  expect(await runCommand()).toEqual({
    code: 1,
    report: { passed: false, failedStep: "write", cleanedUp: true },
    clockTenant: true,
  });
  await server.close();
  server.failNext("DELETE", 503, 2);
  expect(await runCommand()).toEqual({ code: 1, report: { passed: true, cleanedUp: false }, clockTenant: true });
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
