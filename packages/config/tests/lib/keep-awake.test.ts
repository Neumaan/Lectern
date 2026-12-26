import { expect, test } from "vitest";
import { parseKeepAwakeEnv } from "../../index.ts";

const valid = {
  KEEP_AWAKE_TARGET_ORIGIN: "https://api-staging.example.test",
  KEEP_AWAKE_TIMEOUT_MS: "10000",
  RENDER_MONTHLY_INSTANCE_HOURS: "750",
  RENDER_IDLE_SUSPEND_MINUTES: "15",
};

test("reads the liveness target, timeout and Render budget", () => {
  expect(parseKeepAwakeEnv(valid)).toEqual({
    targetOrigin: "https://api-staging.example.test",
    timeoutMs: 10_000,
    renderBudget: { monthlyInstanceHours: 750, idleSuspendMinutes: 15 },
  });
  expect(parseKeepAwakeEnv({ ...valid, KEEP_AWAKE_TARGET_ORIGIN: "http://127.0.0.1:3000" }).targetOrigin).toBe(
    "http://127.0.0.1:3000",
  );
});

test.each([
  ["KEEP_AWAKE_TARGET_ORIGIN", "http://api-staging.example.test"],
  ["KEEP_AWAKE_TARGET_ORIGIN", "https://api-staging.example.test/readyz"],
  ["KEEP_AWAKE_TARGET_ORIGIN", "https://api-staging.example.test/?token=private-token-value"],
  ["KEEP_AWAKE_TARGET_ORIGIN", "https://operator:private-token-value@api-staging.example.test"],
  ["KEEP_AWAKE_TIMEOUT_MS", "0"],
  ["KEEP_AWAKE_TIMEOUT_MS", "30001"],
  ["KEEP_AWAKE_TIMEOUT_MS", "2.5"],
  ["RENDER_MONTHLY_INSTANCE_HOURS", "0"],
  ["RENDER_IDLE_SUSPEND_MINUTES", "-1"],
])("refuses %s=%s and names only the field", (name, value) => {
  expect(() => parseKeepAwakeEnv({ ...valid, [name]: value })).toThrow(
    new Error(`Invalid keep-awake configuration. Fields: ${name}.`),
  );
});

test("names every missing field", () => {
  expect(() => parseKeepAwakeEnv({})).toThrow(
    "Fields: KEEP_AWAKE_TARGET_ORIGIN, KEEP_AWAKE_TIMEOUT_MS, RENDER_MONTHLY_INSTANCE_HOURS, RENDER_IDLE_SUSPEND_MINUTES.",
  );
});
