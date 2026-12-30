import { expect, test } from "vitest";
import {
  applyRuntimeLimits,
  defaultLimits,
  limitConsumers,
  limitKeysFor,
  limitsFor,
  parseLimitsEnv,
  productSettingsSchema,
} from "../../index.ts";

test("hands each consumer its budget in the option names it takes", () => {
  expect(limitsFor("http", defaultLimits)).toEqual({
    deadlineMs: 8000,
    maxAttempts: 5,
    baseBackoffMs: 100,
    maxBackoffMs: 2000,
  });
  expect(limitsFor("storage", defaultLimits)).toEqual({
    temporaryCopyTtlMs: 86_400_000,
    maxSignedUrlLifetimeMs: 86_400_000,
  });
  expect(limitsFor("workspaceAccess", defaultLimits)).toEqual({
    handoffDeadlineMs: 5000,
    exchangeDeadlineMs: 3000,
    checkDeadlineMs: 2000,
    shellDeadlineMs: 3000,
    clerkRequestDeadlineMs: 5000,
    maxRequestBytes: 1_048_576,
    themeCookieMaxAgeSeconds: 31_536_000,
  });
  expect(limitsFor("workspaceSession", defaultLimits)).toEqual({
    lifetimeSeconds: 28_800,
    staffLifetimeSeconds: 28_800,
    customerMaxAgeSeconds: 604_800,
    listPageSize: 100,
    listMaxPages: 10,
  });
});

test("hands each authorization, delivery and storage consumer its budget", () => {
  expect(limitsFor("clerkWebhook", defaultLimits)).toEqual({ toleranceSeconds: 300 });
  expect(limitsFor("emailChange", defaultLimits)).toEqual({ emailChangeSignInWindowSeconds: 600 });
  expect(limitsFor("staffAuthorization", defaultLimits)).toEqual({ staffSecondFactorMaxAgeSeconds: 900 });
  expect(limitsFor("settingsDelivery", defaultLimits)).toEqual({ maxAttempts: 3 });
  expect(limitsFor("catalogCheck", defaultLimits)).toEqual({ deadlineMs: 2000, maxParallel: 10 });
  expect(limitsFor("emailDelivery", defaultLimits)).toEqual({
    maxAttempts: 12,
    baseRetryMs: 60_000,
    maxRetryMs: 21_600_000,
    claimMs: 60_000,
  });
  expect(limitsFor("eventStream", defaultLimits)).toEqual({ maxHistory: 10 });
  expect(limitsFor("renderBudget", defaultLimits)).toEqual({ monthlyInstanceHours: 750, idleSuspendMinutes: 15 });
  expect(limitsFor("database", defaultLimits)).toEqual({
    connectTimeoutMs: 3000,
    idleTimeoutMs: 10_000,
    statementTimeoutMs: 5000,
    maxConnections: 4,
  });
  expect(limitsFor("migrationLock", defaultLimits)).toEqual({ key: 8_421_513, timeoutMs: 30_000, retryMs: 250 });
});

test("names the limits.json keys behind each consumer's options", () => {
  expect(limitKeysFor("migrationLock")).toEqual([
    "migrationLockKey",
    "migrationLockTimeoutMs",
    "migrationLockRetryMs",
  ]);
  expect(limitKeysFor("workspaceAccess")).toEqual([
    "signInSessionDeadlineMs",
    "sessionExchangeDeadlineMs",
    "sessionCheckDeadlineMs",
    "signInShellDeadlineMs",
    "signInClerkDeadlineMs",
    "workspaceRequestMaxBytes",
    "themeCookieMaxAgeSeconds",
  ]);
  expect(limitKeysFor("workspaceSession")).toEqual([
    "workspaceSessionLifetimeSeconds",
    "staffWorkspaceSessionLifetimeSeconds",
    "customerSessionMaxAgeSeconds",
    "sessionListPageSize",
    "sessionListMaxPages",
  ]);
  expect(limitKeysFor("emailChange")).toEqual(["emailChangeSignInWindowSeconds"]);
  expect(limitKeysFor("staffAuthorization")).toEqual(["staffSecondFactorMaxAgeSeconds"]);
  for (const consumer of limitConsumers) {
    const changed = Object.fromEntries(limitKeysFor(consumer).map((key) => [key, -1]));
    const options = Object.values(limitsFor(consumer, { ...defaultLimits, ...changed }));
    expect(options.every((value) => value === -1)).toBe(true);
  }
});

test("bounds the email-change sign-in window deployment setting", () => {
  for (const seconds of [300, 3600]) {
    const limits = parseLimitsEnv({ EMAIL_CHANGE_SIGN_IN_WINDOW_SECONDS: String(seconds) });
    expect(limits.emailChangeSignInWindowSeconds).toBe(seconds);
  }
  for (const value of ["299", "3601", "600.5"]) {
    expect(() => parseLimitsEnv({ EMAIL_CHANGE_SIGN_IN_WINDOW_SECONDS: value })).toThrow(
      "Invalid EMAIL_CHANGE_SIGN_IN_WINDOW_SECONDS.",
    );
  }
});

test("bounds the second-factor recency deployment setting", () => {
  for (const seconds of [300, 3600]) {
    const limits = parseLimitsEnv({ STAFF_SECOND_FACTOR_MAX_AGE_SECONDS: String(seconds) });
    expect(limits.staffSecondFactorMaxAgeSeconds).toBe(seconds);
  }
  for (const value of ["299", "3601", "900.5"]) {
    expect(() => parseLimitsEnv({ STAFF_SECOND_FACTOR_MAX_AGE_SECONDS: value })).toThrow(
      "Invalid STAFF_SECOND_FACTOR_MAX_AGE_SECONDS.",
    );
  }
});

test("bounds the customer max age and staff workspace session lifetime settings", () => {
  for (const seconds of [900, 86_400]) {
    const limits = parseLimitsEnv({ STAFF_WORKSPACE_SESSION_LIFETIME_SECONDS: String(seconds) });
    expect(limits.staffWorkspaceSessionLifetimeSeconds).toBe(seconds);
  }
  for (const value of ["899", "86401", "28800.5"]) {
    expect(() => parseLimitsEnv({ STAFF_WORKSPACE_SESSION_LIFETIME_SECONDS: value })).toThrow(
      "Invalid STAFF_WORKSPACE_SESSION_LIFETIME_SECONDS.",
    );
  }
  for (const seconds of [3_600, 604_800]) {
    const limits = parseLimitsEnv({ CUSTOMER_SESSION_MAX_AGE_SECONDS: String(seconds) });
    expect(limits.customerSessionMaxAgeSeconds).toBe(seconds);
  }
  for (const value of ["3599", "604801", "3600.5"]) {
    expect(() => parseLimitsEnv({ CUSTOMER_SESSION_MAX_AGE_SECONDS: value })).toThrow(
      "Invalid CUSTOMER_SESSION_MAX_AGE_SECONDS.",
    );
  }
});

test.each([
  ["WORKSPACE_REQUEST_MAX_BYTES", "workspaceRequestMaxBytes", 16_384, 1_048_576],
  ["THEME_COOKIE_MAX_AGE_SECONDS", "themeCookieMaxAgeSeconds", 86_400, 34_560_000],
  ["SESSION_LIST_PAGE_SIZE", "sessionListPageSize", 10, 500],
  ["SESSION_LIST_MAX_PAGES", "sessionListMaxPages", 1, 20],
  ["CATALOG_CHECK_MAX_PARALLEL", "catalogCheckMaxParallel", 1, 20],
  ["CLERK_WEBHOOK_TOLERANCE_SECONDS", "clerkWebhookToleranceSeconds", 60, 600],
] as const)("bounds %s", (name, key, min, max) => {
  for (const value of [min, max]) expect(parseLimitsEnv({ [name]: String(value) })[key]).toBe(value);
  for (const value of [min - 1, max + 1]) {
    expect(() => parseLimitsEnv({ [name]: String(value) })).toThrow(
      `Invalid ${name}. Supply an integer from ${min} to ${max}.`,
    );
  }
});

test("gives every limits.json key exactly one consumer", () => {
  for (const key of Object.keys(defaultLimits)) {
    const changed = { ...defaultLimits, [key]: -1 };
    const readers = limitConsumers.filter((consumer) => Object.values(limitsFor(consumer, changed)).includes(-1));
    expect({ key, readers: readers.length }).toEqual({ key, readers: 1 });
  }
});

test("lets environments tune deployment limits within their bounds", () => {
  expect(parseLimitsEnv({})).toEqual(defaultLimits);
  const tuned = parseLimitsEnv({ HTTP_DEADLINE_MS: "9000", WORKSPACE_SESSION_LIFETIME_SECONDS: "3600" });
  expect(tuned.httpDeadlineMs).toBe(9000);
  expect(tuned.workspaceSessionLifetimeSeconds).toBe(3600);
  expect(tuned.dbMaxConnections).toBe(4);
  expect(() => parseLimitsEnv({ HTTP_DEADLINE_MS: "60001" })).toThrow(
    "Invalid HTTP_DEADLINE_MS. Supply an integer from 100 to 60000.",
  );
  expect(() => parseLimitsEnv({ EVENT_REPLAY_HISTORY: "secret-value" })).not.toThrow("secret-value");
  expect(() => parseLimitsEnv({ EVENT_REPLAY_HISTORY: "1.5" })).toThrow("Invalid EVENT_REPLAY_HISTORY.");
  expect(parseLimitsEnv({ SIGN_IN_SHELL_DEADLINE_MS: "4500" }).signInShellDeadlineMs).toBe(4500);
  expect(() => parseLimitsEnv({ SIGN_IN_SHELL_DEADLINE_MS: "10001" })).toThrow(
    "Invalid SIGN_IN_SHELL_DEADLINE_MS. Supply an integer from 250 to 10000.",
  );
  expect(parseLimitsEnv({ SIGN_IN_CLERK_DEADLINE_MS: "8000" }).signInClerkDeadlineMs).toBe(8000);
  expect(() => parseLimitsEnv({ SIGN_IN_CLERK_DEADLINE_MS: "999" })).toThrow(
    "Invalid SIGN_IN_CLERK_DEADLINE_MS. Supply an integer from 1000 to 15000.",
  );
  expect(parseLimitsEnv({ RENDER_IDLE_SUSPEND_MINUTES: "20" }).renderIdleSuspendMinutes).toBe(20);
  expect(() => parseLimitsEnv({ RENDER_MONTHLY_INSTANCE_HOURS: "1e4" })).toThrow(
    "Invalid RENDER_MONTHLY_INSTANCE_HOURS. Supply an integer from 1 to 10000.",
  );
  expect(() => parseLimitsEnv({ RENDER_IDLE_SUSPEND_MINUTES: "1441" })).toThrow(
    "Invalid RENDER_IDLE_SUSPEND_MINUTES. Supply an integer from 1 to 1440.",
  );
});

test("rejects combinations of limits that cannot work together", () => {
  expect(() => parseLimitsEnv({ HTTP_BASE_BACKOFF_MS: "3000" })).toThrow(
    "httpMaxBackoffMs must be greater than or equal to httpBaseBackoffMs.",
  );
  expect(() => parseLimitsEnv({ SESSION_EXCHANGE_DEADLINE_MS: "6000" })).toThrow(
    "sessionExchangeDeadlineMs must be shorter than signInSessionDeadlineMs, which includes it.",
  );
  expect(() => parseLimitsEnv({ CATALOG_CHECK_DEADLINE_MS: "3000" })).toThrow(
    "catalogCheckDeadlineMs must be shorter than sessionExchangeDeadlineMs, the workspace server's wait for the API.",
  );
});

test("keeps runtime limits in published settings and out of the environment", () => {
  expect(() => parseLimitsEnv({ TEMPORARY_COPY_TTL_MS: "3600000" })).toThrow(
    "Invalid TEMPORARY_COPY_TTL_MS. Set it through published settings.",
  );
  const base = { appName: "Studio", artifactTypes: [{ key: "slides", label: "Slides", available: true }] };
  const settings = productSettingsSchema.parse({ ...base, limits: { temporaryCopyTtlMs: 3_600_000 } });
  expect(applyRuntimeLimits(defaultLimits, settings.limits).temporaryCopyTtlMs).toBe(3_600_000);
  expect(applyRuntimeLimits(defaultLimits, undefined)).toEqual(defaultLimits);
  expect(() => productSettingsSchema.parse({ ...base, limits: { httpDeadlineMs: 9000 } })).toThrow();
  expect(() => productSettingsSchema.parse({ ...base, limits: { temporaryCopyTtlMs: 1 } })).toThrow();
});
