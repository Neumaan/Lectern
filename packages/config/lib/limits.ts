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

/** The options each consumer takes. A server package declares the same names as its own parameters. */
export type ConsumerLimits = {
  database: {
    connectTimeoutMs: number;
    idleTimeoutMs: number;
    statementTimeoutMs: number;
    maxConnections: number;
  };
  /** The advisory lock every migration runner of one database takes before it reads the ledger. */
  migrationLock: { key: number; timeoutMs: number; retryMs: number };
  http: { deadlineMs: number; maxAttempts: number; baseBackoffMs: number; maxBackoffMs: number };
  storage: { temporaryCopyTtlMs: number; maxSignedUrlLifetimeMs: number };
  /**
   * `shellDeadlineMs` bounds each workspace and sign-in page's read of the published content and features.
   * `clerkRequestDeadlineMs` bounds each Clerk request the browser makes over the visitor's own network,
   * so it is separate from the provider's server-side `clerk.deadlineMs`.
   * `maxRequestBytes` caps each body the workspace server forwards to the API.
   * `themeCookieMaxAgeSeconds` is how long the browser keeps the saved theme for the first paint.
   */
  workspaceAccess: {
    handoffDeadlineMs: number;
    exchangeDeadlineMs: number;
    checkDeadlineMs: number;
    shellDeadlineMs: number;
    clerkRequestDeadlineMs: number;
    maxRequestBytes: number;
    themeCookieMaxAgeSeconds: number;
  };
  workspaceSession: {
    lifetimeSeconds: number;
    staffLifetimeSeconds: number;
    customerMaxAgeSeconds: number;
    /** Sign-out everywhere reads the active sessions in pages of `listPageSize`, at most `listMaxPages` of them. */
    listPageSize: number;
    listMaxPages: number;
  };
  /** How far a signed webhook's timestamp may be from the API's clock. */
  clerkWebhook: { toleranceSeconds: number };
  emailChange: { emailChangeSignInWindowSeconds: number };
  staffAuthorization: { staffSecondFactorMaxAgeSeconds: number };
  settingsDelivery: { maxAttempts: number };
  /** One deadline for every Dodo product read of a settings change, and how many reads run at once. */
  catalogCheck: { deadlineMs: number; maxParallel: number };
  emailDelivery: { maxAttempts: number; baseRetryMs: number; maxRetryMs: number; claimMs: number };
  eventStream: { maxHistory: number };
  /** The Render workspace allowance the API draws on, and how long Render waits before suspending it. */
  renderBudget: { monthlyInstanceHours: number; idleSuspendMinutes: number };
};

export type LimitConsumer = keyof ConsumerLimits;

type ReadLimit = (key: keyof LimitsConfig) => number;

/**
 * Which limits.json key feeds each option of each consumer. `limitsFor` and `limitKeysFor` both read this table.
 * Each entry must read each key unconditionally and exactly once, so `limitKeysFor` sees every key in option order.
 */
const consumerOptions: { readonly [C in LimitConsumer]: (read: ReadLimit) => ConsumerLimits[C] } = {
  database: (read) => ({
    connectTimeoutMs: read("dbConnectTimeoutMs"),
    idleTimeoutMs: read("dbIdleTimeoutMs"),
    statementTimeoutMs: read("dbStatementTimeoutMs"),
    maxConnections: read("dbMaxConnections"),
  }),
  migrationLock: (read) => ({
    key: read("migrationLockKey"),
    timeoutMs: read("migrationLockTimeoutMs"),
    retryMs: read("migrationLockRetryMs"),
  }),
  http: (read) => ({
    deadlineMs: read("httpDeadlineMs"),
    maxAttempts: read("httpMaxAttempts"),
    baseBackoffMs: read("httpBaseBackoffMs"),
    maxBackoffMs: read("httpMaxBackoffMs"),
  }),
  storage: (read) => ({
    temporaryCopyTtlMs: read("temporaryCopyTtlMs"),
    maxSignedUrlLifetimeMs: read("maxSignedUrlLifetimeMs"),
  }),
  workspaceAccess: (read) => ({
    handoffDeadlineMs: read("signInSessionDeadlineMs"),
    exchangeDeadlineMs: read("sessionExchangeDeadlineMs"),
    checkDeadlineMs: read("sessionCheckDeadlineMs"),
    shellDeadlineMs: read("signInShellDeadlineMs"),
    clerkRequestDeadlineMs: read("signInClerkDeadlineMs"),
    maxRequestBytes: read("workspaceRequestMaxBytes"),
    themeCookieMaxAgeSeconds: read("themeCookieMaxAgeSeconds"),
  }),
  workspaceSession: (read) => ({
    lifetimeSeconds: read("workspaceSessionLifetimeSeconds"),
    staffLifetimeSeconds: read("staffWorkspaceSessionLifetimeSeconds"),
    customerMaxAgeSeconds: read("customerSessionMaxAgeSeconds"),
    listPageSize: read("sessionListPageSize"),
    listMaxPages: read("sessionListMaxPages"),
  }),
  clerkWebhook: (read) => ({ toleranceSeconds: read("clerkWebhookToleranceSeconds") }),
  emailChange: (read) => ({ emailChangeSignInWindowSeconds: read("emailChangeSignInWindowSeconds") }),
  staffAuthorization: (read) => ({ staffSecondFactorMaxAgeSeconds: read("staffSecondFactorMaxAgeSeconds") }),
  settingsDelivery: (read) => ({ maxAttempts: read("settingsDeliveryMaxAttempts") }),
  catalogCheck: (read) => ({
    deadlineMs: read("catalogCheckDeadlineMs"),
    maxParallel: read("catalogCheckMaxParallel"),
  }),
  emailDelivery: (read) => ({
    maxAttempts: read("emailMaxAttempts"),
    baseRetryMs: read("emailBaseRetryMs"),
    maxRetryMs: read("emailMaxRetryMs"),
    claimMs: read("emailClaimMs"),
  }),
  eventStream: (read) => ({ maxHistory: read("eventReplayHistory") }),
  renderBudget: (read) => ({
    monthlyInstanceHours: read("renderMonthlyInstanceHours"),
    idleSuspendMinutes: read("renderIdleSuspendMinutes"),
  }),
};

export const limitConsumers: readonly LimitConsumer[] = [
  "database",
  "migrationLock",
  "http",
  "storage",
  "workspaceAccess",
  "workspaceSession",
  "clerkWebhook",
  "emailChange",
  "staffAuthorization",
  "settingsDelivery",
  "catalogCheck",
  "emailDelivery",
  "eventStream",
  "renderBudget",
];

/**
 * The budget one consumer receives, named as that consumer's options. The composition root passes it in,
 * so server packages never import this package.
 */
export function limitsFor<C extends LimitConsumer>(consumer: C, limits: LimitsConfig): ConsumerLimits[C] {
  return consumerOptions[consumer]((key) => limits[key]);
}

/** The limits.json keys one consumer reads, in its option order. Env readers and generators use these names. */
export function limitKeysFor(consumer: LimitConsumer): readonly (keyof LimitsConfig)[] {
  const keys: (keyof LimitsConfig)[] = [];
  consumerOptions[consumer]((key) => {
    keys.push(key);
    return defaultLimits[key];
  });
  return keys;
}
