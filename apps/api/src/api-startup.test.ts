import { expect, test } from "vitest";
import { bindShutdown, loadApiStartup } from "./api-startup.ts";

test("refuses settings delivery attempts outside the limits.json bounds", () => {
  expect(() => loadApiStartup({ APP_PROFILE: "local", SETTINGS_DELIVERY_MAX_ATTEMPTS: "11" })).toThrow(
    "Invalid SETTINGS_DELIVERY_MAX_ATTEMPTS. Supply an integer from 1 to 10.",
  );
});

test("loads the operations tenant and second-factor window for staff authorization", () => {
  const tenant = "0199f0c0-0000-7000-8000-000000000005";
  const startup = loadApiStartup({
    APP_PROFILE: "local",
    OPERATIONS_TENANT_ID: tenant,
    STAFF_SECOND_FACTOR_MAX_AGE_SECONDS: "300",
  });
  expect(startup.options.staffAuthorization).toEqual({
    operationsTenantId: tenant,
    staffSecondFactorMaxAgeSeconds: 300,
  });
});

test("closes the API once for repeated signals and reports a failed close", async () => {
  const listeners = new Map<string, () => void>();
  const errors: string[] = [];
  let closes = 0;
  const api = {
    close: () => {
      closes += 1;
      return Promise.reject(new Error("socket stuck"));
    },
    log: { error: (message: string) => void errors.push(message) },
  };
  bindShutdown(api, { once: (event, listener) => listeners.set(event, listener) });
  try {
    listeners.get("SIGTERM")?.();
    listeners.get("SIGINT")?.();
    await expect.poll(() => errors).toEqual(["API shutdown failed"]);
    expect([closes, process.exitCode]).toEqual([1, 1]);
  } finally {
    process.exitCode = undefined;
  }
});
