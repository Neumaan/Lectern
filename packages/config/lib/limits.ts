import { z } from "zod";
import limitsDefaults from "../defaults/limits.json" with { type: "json" };

/** Environment variables by name, as in deployment-settings.ts. Importing that module here would create a cycle. */
type EnvRecord = Readonly<Record<string, string | undefined>>;

/** Reviewed ceilings that no environment or published setting may exceed. */
export const limitsBounds = {
  dbConnectTimeoutMs: { min: 1, max: 10_000 },
  dbIdleTimeoutMs: { min: 1, max: 60_000 },
  dbStatementTimeoutMs: { min: 1, max: 30_000 },
  dbMaxConnections: { min: 1, max: 20 },
  migrationLockKey: { min: 1, max: 2_147_483_647 },
  migrationLockTimeoutMs: { min: 1, max: 600_000 },
  migrationLockRetryMs: { min: 10, max: 10_000 },
  httpDeadlineMs: { min: 100, max: 60_000 },
  httpMaxAttempts: { min: 1, max: 10 },
  httpBaseBackoffMs: { min: 10, max: 5_000 },
  httpMaxBackoffMs: { min: 50, max: 30_000 },
  temporaryCopyTtlMs: { min: 60_000, max: 7 * 86_400_000 },
  maxSignedUrlLifetimeMs: { min: 60_000, max: 7 * 86_400_000 },
  signInSessionDeadlineMs: { min: 500, max: 30_000 },
  sessionExchangeDeadlineMs: { min: 250, max: 30_000 },
  sessionCheckDeadlineMs: { min: 250, max: 10_000 },
  signInShellDeadlineMs: { min: 250, max: 10_000 },
  signInClerkDeadlineMs: { min: 1_000, max: 15_000 },
  // The API refuses a larger body itself, so a higher ceiling would only move the refusal.
  workspaceRequestMaxBytes: { min: 16_384, max: 1_048_576 },
  themeCookieMaxAgeSeconds: { min: 86_400, max: 34_560_000 },
  workspaceSessionLifetimeSeconds: { min: 900, max: 86_400 },
  staffWorkspaceSessionLifetimeSeconds: { min: 900, max: 86_400 },
  customerSessionMaxAgeSeconds: { min: 3_600, max: 604_800 },
  sessionListPageSize: { min: 10, max: 500 },
  sessionListMaxPages: { min: 1, max: 20 },
  clerkWebhookToleranceSeconds: { min: 60, max: 600 },
  emailChangeSignInWindowSeconds: { min: 300, max: 3_600 },
  staffSecondFactorMaxAgeSeconds: { min: 300, max: 3_600 },
  settingsDeliveryMaxAttempts: { min: 1, max: 10 },
  catalogCheckDeadlineMs: { min: 200, max: 10_000 },
  // Dodo allows a business 40 requests a second, and every other billing call shares that allowance.
  catalogCheckMaxParallel: { min: 1, max: 20 },
  // Dodo accepts 15 minutes to 24 hours. An hour less keeps every retry inside the 24 hours it remembers a key.
  // Source: https://docs.dodopayments.com/api-reference/checkout-sessions/create.md
  checkoutSessionMinutes: { min: 15, max: 1_380 },
  // Dodo gives up on a webhook after 30 seconds. The rest of that time belongs to the database.
  // Source: https://docs.dodopayments.com/developer-resources/webhooks.md
  purchaseSyncDeadlineMs: { min: 1_000, max: 20_000 },
  dodoWebhookToleranceSeconds: { min: 60, max: 600 },
  emailMaxAttempts: { min: 1, max: 20 },
  emailBaseRetryMs: { min: 1_000, max: 3_600_000 },
  emailMaxRetryMs: { min: 1_000, max: 86_400_000 },
  // Longer than any Brevo deadline, so no other instance takes a message while its send can still be answered.
  emailClaimMs: { min: 30_000, max: 600_000 },
  eventReplayHistory: { min: 1, max: 1_000 },
  renderMonthlyInstanceHours: { min: 1, max: 10_000 },
  renderIdleSuspendMinutes: { min: 1, max: 1_440 },
} as const;

type Bounds = { readonly min: number; readonly max: number };

const boundedLimit = (bounds: Bounds) => z.number().int().min(bounds.min).max(bounds.max);

const limitsObjectSchema = z
  .object({
    dbConnectTimeoutMs: boundedLimit(limitsBounds.dbConnectTimeoutMs),
    dbIdleTimeoutMs: boundedLimit(limitsBounds.dbIdleTimeoutMs),
    dbStatementTimeoutMs: boundedLimit(limitsBounds.dbStatementTimeoutMs),
    dbMaxConnections: boundedLimit(limitsBounds.dbMaxConnections),
    migrationLockKey: boundedLimit(limitsBounds.migrationLockKey),
    migrationLockTimeoutMs: boundedLimit(limitsBounds.migrationLockTimeoutMs),
    migrationLockRetryMs: boundedLimit(limitsBounds.migrationLockRetryMs),
    httpDeadlineMs: boundedLimit(limitsBounds.httpDeadlineMs),
    httpMaxAttempts: boundedLimit(limitsBounds.httpMaxAttempts),
    httpBaseBackoffMs: boundedLimit(limitsBounds.httpBaseBackoffMs),
    httpMaxBackoffMs: boundedLimit(limitsBounds.httpMaxBackoffMs),
    temporaryCopyTtlMs: boundedLimit(limitsBounds.temporaryCopyTtlMs),
    maxSignedUrlLifetimeMs: boundedLimit(limitsBounds.maxSignedUrlLifetimeMs),
    signInSessionDeadlineMs: boundedLimit(limitsBounds.signInSessionDeadlineMs),
    sessionExchangeDeadlineMs: boundedLimit(limitsBounds.sessionExchangeDeadlineMs),
    sessionCheckDeadlineMs: boundedLimit(limitsBounds.sessionCheckDeadlineMs),
    signInShellDeadlineMs: boundedLimit(limitsBounds.signInShellDeadlineMs),
    signInClerkDeadlineMs: boundedLimit(limitsBounds.signInClerkDeadlineMs),
    workspaceRequestMaxBytes: boundedLimit(limitsBounds.workspaceRequestMaxBytes),
    themeCookieMaxAgeSeconds: boundedLimit(limitsBounds.themeCookieMaxAgeSeconds),
    workspaceSessionLifetimeSeconds: boundedLimit(limitsBounds.workspaceSessionLifetimeSeconds),
    staffWorkspaceSessionLifetimeSeconds: boundedLimit(limitsBounds.staffWorkspaceSessionLifetimeSeconds),
    customerSessionMaxAgeSeconds: boundedLimit(limitsBounds.customerSessionMaxAgeSeconds),
    sessionListPageSize: boundedLimit(limitsBounds.sessionListPageSize),
    sessionListMaxPages: boundedLimit(limitsBounds.sessionListMaxPages),
    clerkWebhookToleranceSeconds: boundedLimit(limitsBounds.clerkWebhookToleranceSeconds),
    emailChangeSignInWindowSeconds: boundedLimit(limitsBounds.emailChangeSignInWindowSeconds),
    staffSecondFactorMaxAgeSeconds: boundedLimit(limitsBounds.staffSecondFactorMaxAgeSeconds),
    settingsDeliveryMaxAttempts: boundedLimit(limitsBounds.settingsDeliveryMaxAttempts),
    catalogCheckDeadlineMs: boundedLimit(limitsBounds.catalogCheckDeadlineMs),
    catalogCheckMaxParallel: boundedLimit(limitsBounds.catalogCheckMaxParallel),
    checkoutSessionMinutes: boundedLimit(limitsBounds.checkoutSessionMinutes),
    purchaseSyncDeadlineMs: boundedLimit(limitsBounds.purchaseSyncDeadlineMs),
    dodoWebhookToleranceSeconds: boundedLimit(limitsBounds.dodoWebhookToleranceSeconds),
    emailMaxAttempts: boundedLimit(limitsBounds.emailMaxAttempts),
    emailBaseRetryMs: boundedLimit(limitsBounds.emailBaseRetryMs),
    emailMaxRetryMs: boundedLimit(limitsBounds.emailMaxRetryMs),
    emailClaimMs: boundedLimit(limitsBounds.emailClaimMs),
    eventReplayHistory: boundedLimit(limitsBounds.eventReplayHistory),
    renderMonthlyInstanceHours: boundedLimit(limitsBounds.renderMonthlyInstanceHours),
    renderIdleSuspendMinutes: boundedLimit(limitsBounds.renderIdleSuspendMinutes),
  })
  .strict();

export const limitsSchema = limitsObjectSchema
  .refine(
    (value) => value.httpMaxBackoffMs >= value.httpBaseBackoffMs,
    "httpMaxBackoffMs must be greater than or equal to httpBaseBackoffMs.",
  )
  .refine(
    (value) => value.emailMaxRetryMs >= value.emailBaseRetryMs,
    "emailMaxRetryMs must be greater than or equal to emailBaseRetryMs.",
  )
  .refine(
    (value) => value.sessionExchangeDeadlineMs < value.signInSessionDeadlineMs,
    "sessionExchangeDeadlineMs must be shorter than signInSessionDeadlineMs, which includes it.",
  )
  .refine(
    (value) => value.catalogCheckDeadlineMs < value.sessionExchangeDeadlineMs,
    "catalogCheckDeadlineMs must be shorter than sessionExchangeDeadlineMs, the workspace server's wait for the API.",
  );

export type LimitsConfig = z.infer<typeof limitsSchema>;

export const defaultLimits: LimitsConfig = limitsSchema.parse(limitsDefaults);

/** Business limits an operator edits through a published settings version. Every other limit is a deployment setting. */
export const runtimeLimitsOverridesSchema = limitsObjectSchema
  .pick({ temporaryCopyTtlMs: true })
  .partial()
  .strict();
const runtimeLimitKeys: ReadonlySet<string> = new Set(Object.keys(runtimeLimitsOverridesSchema.shape));

export type RuntimeLimitsOverrides = z.infer<typeof runtimeLimitsOverridesSchema>;

/** Applies the limits of the active published settings version on top of the deployment limits. */
export function applyRuntimeLimits(
  limits: LimitsConfig,
  overrides: RuntimeLimitsOverrides | undefined,
): LimitsConfig {
  return limitsSchema.parse({ ...limits, ...overrides });
}

/** The env var that tunes a limit: `httpDeadlineMs` is `HTTP_DEADLINE_MS`. */
export function limitEnvName(key: string): string {
  return key.replace(/[A-Z]/gu, (letter) => `_${letter}`).toUpperCase();
}

export function parseBoundedIntEnv(name: string, raw: string, bounds: Bounds): number {
  const value = /^\d+$/u.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(value) || value < bounds.min || value > bounds.max) {
    throw new Error(`Invalid ${name}. Supply an integer from ${bounds.min} to ${bounds.max}.`);
  }
  return value;
}

/** Reads every deployment limit from its env var within `limitsBounds`; unset vars keep the reviewed default. */
export function parseLimitsEnv(env: EnvRecord): LimitsConfig {
  const values: Record<string, number> = { ...defaultLimits };
  for (const [key, bounds] of Object.entries(limitsBounds)) {
    const name = limitEnvName(key);
    const raw = env[name];
    if (raw === undefined) continue;
    if (runtimeLimitKeys.has(key)) throw new Error(`Invalid ${name}. Set it through published settings.`);
    values[key] = parseBoundedIntEnv(name, raw, bounds);
  }
  const result = limitsSchema.safeParse(values);
  if (!result.success)
    throw new Error(`Invalid limits. ${result.error.issues.map((issue) => issue.message).join(" ")}`);
  return result.data;
}
