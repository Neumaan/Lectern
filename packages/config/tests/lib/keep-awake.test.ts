import { expect, expectTypeOf, test } from "vitest";
import { defaultProviders, parseKeepAwakeEnv, parseProvidersEnv, type KeepAwakeEnv } from "../../index.ts";

const staging = { APP_ENVIRONMENT: "staging", KEEP_AWAKE_TARGET_ORIGIN: "https://api-staging.example.test" };

test("reads the liveness target and takes the ping budget and Render budget from their config owners", () => {
  expect(parseKeepAwakeEnv(staging)).toEqual({
    targetOrigin: "https://api-staging.example.test",
    deadlineMs: 10_000,
    maxAttempts: 1,
    renderBudget: { monthlyInstanceHours: 750, idleSuspendMinutes: 15 },
  });
  expect(
    parseKeepAwakeEnv({
      ...staging,
      KEEP_AWAKE_TARGET_ORIGIN: "https://api-staging.example.test/",
      KEEP_AWAKE_DEADLINE_MS: "2500",
      RENDER_MONTHLY_INSTANCE_HOURS: "800",
      RENDER_IDLE_SUSPEND_MINUTES: "20",
    }),
  ).toEqual({
    targetOrigin: "https://api-staging.example.test",
    deadlineMs: 2500,
    maxAttempts: 1,
    renderBudget: { monthlyInstanceHours: 800, idleSuspendMinutes: 20 },
  });
});

test("allows a plain HTTP target only outside hosted environments", () => {
  const local = { APP_ENVIRONMENT: "local", KEEP_AWAKE_TARGET_ORIGIN: "http://127.0.0.1:3000" };
  expect(parseKeepAwakeEnv(local).targetOrigin).toBe("http://127.0.0.1:3000");
  for (const APP_ENVIRONMENT of ["staging", "production"]) {
    expect(() => parseKeepAwakeEnv({ ...local, APP_ENVIRONMENT })).toThrow(
      new Error("Invalid KEEP_AWAKE_TARGET_ORIGIN. Supply an HTTPS URL without credentials, query or fragment."),
    );
  }
});

test.each([
  ["KEEP_AWAKE_TARGET_ORIGIN", "https://operator:private-token-value@api-staging.example.test"],
  ["KEEP_AWAKE_TARGET_ORIGIN", "https://api-staging.example.test/?token=private-token-value"],
  ["KEEP_AWAKE_TARGET_ORIGIN", "https://api-staging.example.test/readyz"],
  ["KEEP_AWAKE_DEADLINE_MS", "1e4"],
  ["KEEP_AWAKE_DEADLINE_MS", "30001"],
  ["KEEP_AWAKE_MAX_ATTEMPTS", "3"],
  ["RENDER_MONTHLY_INSTANCE_HOURS", "1e4"],
  ["RENDER_IDLE_SUSPEND_MINUTES", "0"],
])("refuses %s=%s and names only the setting", (name, value) => {
  expect(() => parseKeepAwakeEnv({ ...staging, [name]: value })).toThrow(new RegExp(`^Invalid ${name}\\.`, "u"));
  expect(() => parseKeepAwakeEnv({ ...staging, [name]: value })).not.toThrow("private-token-value");
});

test("requires the target and the environment marker that decides whether HTTPS is required", () => {
  expect(() => parseKeepAwakeEnv({ APP_ENVIRONMENT: "staging" })).toThrow(
    "Invalid KEEP_AWAKE_TARGET_ORIGIN. Supply an HTTPS URL without credentials, query or fragment.",
  );
  expect(() => parseKeepAwakeEnv({ KEEP_AWAKE_TARGET_ORIGIN: "http://api-staging.example.test" })).toThrow(
    "Invalid APP_ENVIRONMENT. Supply local, ci, staging or production.",
  );
  expect(() => parseKeepAwakeEnv({ ...staging, APP_ENVIRONMENT: "prod" })).toThrow("Invalid APP_ENVIRONMENT.");
});

test("types the ping budget as a single attempt, so it fits a call budget that forbids retries", () => {
  // A budget with one attempt carries no backoff; any other attempt count must name its backoff.
  type SingleAttempt = { deadlineMs: number; maxAttempts: 1 };
  expectTypeOf<Pick<KeepAwakeEnv, "deadlineMs" | "maxAttempts">>().toEqualTypeOf<SingleAttempt>();
  expectTypeOf(parseProvidersEnv({}).keepAwake).toEqualTypeOf<SingleAttempt>();
  expectTypeOf(defaultProviders.keepAwake.maxAttempts).toEqualTypeOf<1>();
  expect(parseProvidersEnv({ KEEP_AWAKE_MAX_ATTEMPTS: "1" }).keepAwake.maxAttempts).toBe(1);
});
