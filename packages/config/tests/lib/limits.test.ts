import { expect, test } from "vitest";
import { defaultLimits, limitsSchema } from "../../index.ts";

test("validates default operational limits and enforces bounds", () => {
  expect(defaultLimits).toEqual({
    dbConnectTimeoutMs: 3000,
    dbIdleTimeoutMs: 10000,
    dbStatementTimeoutMs: 5000,
    dbMaxConnections: 4,
    migrationLockKey: 8421513,
    migrationLockTimeoutMs: 30000,
    migrationLockRetryMs: 250,
    httpDeadlineMs: 8000,
    httpMaxAttempts: 5,
    httpBaseBackoffMs: 100,
    httpMaxBackoffMs: 2000,
    temporaryCopyTtlMs: 86400000,
    maxSignedUrlLifetimeMs: 86400000,
    signInSessionDeadlineMs: 5000,
    sessionExchangeDeadlineMs: 3000,
    sessionCheckDeadlineMs: 2000,
    signInShellDeadlineMs: 3000,
    signInClerkDeadlineMs: 5000,
    workspaceSessionLifetimeSeconds: 28800,
    staffWorkspaceSessionLifetimeSeconds: 28800,
    customerSessionMaxAgeSeconds: 604800,
    emailChangeSignInWindowSeconds: 600,
    staffSecondFactorMaxAgeSeconds: 900,
    settingsDeliveryMaxAttempts: 3,
    eventReplayHistory: 10,
    renderMonthlyInstanceHours: 750,
    renderIdleSuspendMinutes: 15,
  });
  expect(() => limitsSchema.parse({ ...defaultLimits, dbConnectTimeoutMs: 0 })).toThrow();
  expect(() => limitsSchema.parse({ ...defaultLimits, httpMaxAttempts: 99 })).toThrow();
  expect(() => limitsSchema.parse({ ...defaultLimits, httpBaseBackoffMs: 1000, httpMaxBackoffMs: 500 })).toThrow(
    "httpMaxBackoffMs must be greater than or equal to httpBaseBackoffMs.",
  );
});
