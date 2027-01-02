import { expect, test } from "vitest";
import { defaultLimits, limitConsumers, limitKeysFor, limitsFor } from "../../index.ts";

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
  expect(limitsFor("checkout", defaultLimits)).toEqual({ sessionMinutes: 1380 });
  expect(limitsFor("purchaseSync", defaultLimits)).toEqual({ deadlineMs: 15_000 });
  expect(limitsFor("dodoWebhook", defaultLimits)).toEqual({ toleranceSeconds: 300 });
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

test("gives every limits.json key exactly one consumer", () => {
  for (const key of Object.keys(defaultLimits)) {
    const changed = { ...defaultLimits, [key]: -1 };
    const readers = limitConsumers.filter((consumer) => Object.values(limitsFor(consumer, changed)).includes(-1));
    expect({ key, readers: readers.length }).toEqual({ key, readers: 1 });
  }
});
