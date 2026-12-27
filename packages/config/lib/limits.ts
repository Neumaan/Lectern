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
  workspaceSessionLifetimeSeconds: { min: 900, max: 86_400 },
  settingsDeliveryMaxAttempts: { min: 1, max: 10 },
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
    workspaceSessionLifetimeSeconds: boundedLimit(limitsBounds.workspaceSessionLifetimeSeconds),
    settingsDeliveryMaxAttempts: boundedLimit(limitsBounds.settingsDeliveryMaxAttempts),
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
    (value) => value.sessionExchangeDeadlineMs < value.signInSessionDeadlineMs,
    "sessionExchangeDeadlineMs must be shorter than signInSessionDeadlineMs, which includes it.",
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
  http: { deadlineMs: number; maxAttempts: number; baseBackoffMs: number; maxBackoffMs: number };
  storage: { temporaryCopyTtlMs: number; maxSignedUrlLifetimeMs: number };
  /**
   * `shellDeadlineMs` bounds each workspace and sign-in page's read of the published content and features.
   * `clerkRequestDeadlineMs` bounds each Clerk request the browser makes over the visitor's own network,
   * so it is separate from the provider's server-side `clerk.deadlineMs`.
   */
  workspaceAccess: {
    handoffDeadlineMs: number;
    exchangeDeadlineMs: number;
    checkDeadlineMs: number;
    shellDeadlineMs: number;
    clerkRequestDeadlineMs: number;
  };
  workspaceSession: { lifetimeSeconds: number };
  settingsDelivery: { maxAttempts: number };
  eventStream: { maxHistory: number };
  /** The Render workspace allowance the API draws on, and how long Render waits before suspending it. */
  renderBudget: { monthlyInstanceHours: number; idleSuspendMinutes: number };
};

export type LimitConsumer = keyof ConsumerLimits;

const consumerOptions: { readonly [C in LimitConsumer]: (limits: LimitsConfig) => ConsumerLimits[C] } = {
  database: (limits) => ({
    connectTimeoutMs: limits.dbConnectTimeoutMs,
    idleTimeoutMs: limits.dbIdleTimeoutMs,
    statementTimeoutMs: limits.dbStatementTimeoutMs,
    maxConnections: limits.dbMaxConnections,
  }),
  http: (limits) => ({
    deadlineMs: limits.httpDeadlineMs,
    maxAttempts: limits.httpMaxAttempts,
    baseBackoffMs: limits.httpBaseBackoffMs,
    maxBackoffMs: limits.httpMaxBackoffMs,
  }),
  storage: (limits) => ({
    temporaryCopyTtlMs: limits.temporaryCopyTtlMs,
    maxSignedUrlLifetimeMs: limits.maxSignedUrlLifetimeMs,
  }),
  workspaceAccess: (limits) => ({
    handoffDeadlineMs: limits.signInSessionDeadlineMs,
    exchangeDeadlineMs: limits.sessionExchangeDeadlineMs,
    checkDeadlineMs: limits.sessionCheckDeadlineMs,
    shellDeadlineMs: limits.signInShellDeadlineMs,
    clerkRequestDeadlineMs: limits.signInClerkDeadlineMs,
  }),
  workspaceSession: (limits) => ({ lifetimeSeconds: limits.workspaceSessionLifetimeSeconds }),
  settingsDelivery: (limits) => ({ maxAttempts: limits.settingsDeliveryMaxAttempts }),
  eventStream: (limits) => ({ maxHistory: limits.eventReplayHistory }),
  renderBudget: (limits) => ({
    monthlyInstanceHours: limits.renderMonthlyInstanceHours,
    idleSuspendMinutes: limits.renderIdleSuspendMinutes,
  }),
};

export const limitConsumers: readonly LimitConsumer[] = [
  "database",
  "http",
  "storage",
  "workspaceAccess",
  "workspaceSession",
  "settingsDelivery",
  "eventStream",
  "renderBudget",
];

/**
 * The budget one consumer receives, named as that consumer's options. The composition root passes it in,
 * so server packages never import this package.
 */
export function limitsFor<C extends LimitConsumer>(consumer: C, limits: LimitsConfig): ConsumerLimits[C] {
  return consumerOptions[consumer](limits);
}
