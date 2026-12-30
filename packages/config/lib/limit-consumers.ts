import { defaultLimits, type LimitsConfig } from "./limits.ts";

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
  /** How long the customer has to pay after choosing an offer. */
  checkout: { sessionMinutes: number };
  /** One deadline for every Dodo read of a sync, repeats included. */
  purchaseSync: { deadlineMs: number };
  /** How far a signed Dodo webhook's timestamp may be from the API's clock. */
  dodoWebhook: { toleranceSeconds: number };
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
  checkout: (read) => ({ sessionMinutes: read("checkoutSessionMinutes") }),
  purchaseSync: (read) => ({ deadlineMs: read("purchaseSyncDeadlineMs") }),
  dodoWebhook: (read) => ({ toleranceSeconds: read("dodoWebhookToleranceSeconds") }),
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
  "checkout",
  "purchaseSync",
  "dodoWebhook",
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
