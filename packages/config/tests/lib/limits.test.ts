import { expect, test } from "vitest";
import { defaultLimits, limitsSchema } from "../../index.ts";

const reviewedDefaults = {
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
  workspaceRequestMaxBytes: 1048576,
  themeCookieMaxAgeSeconds: 31536000,
  sessionListPageSize: 100,
  sessionListMaxPages: 10,
  clerkWebhookToleranceSeconds: 300,
  workspaceSessionLifetimeSeconds: 28800,
  staffWorkspaceSessionLifetimeSeconds: 28800,
  customerSessionMaxAgeSeconds: 604800,
  emailChangeSignInWindowSeconds: 600,
  staffSecondFactorMaxAgeSeconds: 900,
  settingsDeliveryMaxAttempts: 3,
  catalogCheckDeadlineMs: 2000,
  catalogCheckMaxParallel: 10,
  checkoutSessionMinutes: 1380,
  purchaseSyncDeadlineMs: 15000,
  dodoWebhookToleranceSeconds: 300,
  emailMaxAttempts: 12,
  emailBaseRetryMs: 60000,
  emailMaxRetryMs: 21600000,
  emailClaimMs: 60000,
  eventReplayHistory: 10,
  renderMonthlyInstanceHours: 750,
  renderIdleSuspendMinutes: 15,
};

test("validates the default operational limits", () => {
  expect(defaultLimits).toEqual(reviewedDefaults);
});

test("refuses a limit outside its bounds and a backoff ceiling below its base", () => {
  expect(() => limitsSchema.parse({ ...defaultLimits, dbConnectTimeoutMs: 0 })).toThrow();
  expect(() => limitsSchema.parse({ ...defaultLimits, httpMaxAttempts: 99 })).toThrow();
  expect(() => limitsSchema.parse({ ...defaultLimits, httpBaseBackoffMs: 1000, httpMaxBackoffMs: 500 })).toThrow(
    "httpMaxBackoffMs must be greater than or equal to httpBaseBackoffMs.",
  );
  expect(() => limitsSchema.parse({ ...defaultLimits, emailMaxRetryMs: 59_999 })).toThrow(
    "emailMaxRetryMs must be greater than or equal to emailBaseRetryMs.",
  );
});
