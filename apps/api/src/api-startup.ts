import { parseWorkspaceProxySecretEnv, resolveEnvironment } from "@acme/config";
import { createLogger } from "@acme/logger";
import { createRateLimiter } from "@acme/security";
import {
  isHosted,
  loadApiEnv,
  loadBrevoEnv,
  loadDodoKey,
  loadDodoWebhookEnv,
  loadClerkWebhookEnv,
  loadPublicSettingsEnv,
  loadSentryEnv,
  loadSettingsBucketEnv,
  loadUpstashEnv,
} from "./env.ts";
import {
  configureBilling,
  configureWorkspaceAuth,
  loadOutboundBudgets,
  type OutboundBudgets,
} from "./outbound-budgets.ts";
import { createSentryReporter, type SentryReporter } from "./sentry.ts";

function buildSentryReporter(
  env: NodeJS.ProcessEnv,
  release: string | undefined,
  budgets: OutboundBudgets,
  logger: ReturnType<typeof createLogger>,
): SentryReporter | undefined {
  const sentryConfig = loadSentryEnv(env);
  if (sentryConfig === undefined || release === undefined) return undefined;
  return createSentryReporter({
    ...sentryConfig,
    ...budgets.sentry,
    release,
    environment: resolveEnvironment(env),
    warn: (message) => logger.warn(message),
  });
}

function buildRateLimiter(
  env: NodeJS.ProcessEnv,
  budgets: OutboundBudgets,
  logger: ReturnType<typeof createLogger>,
  sentry: SentryReporter | undefined,
) {
  const upstash = loadUpstashEnv(env, budgets.upstash.apiBaseUrl);
  if (upstash === undefined) return undefined;
  return createRateLimiter({
    apiBaseUrl: upstash.apiBaseUrl,
    deadlineMs: budgets.upstash.deadlineMs,
    token: upstash.token,
    clock: () => Date.now(),
    logger,
    ...(sentry === undefined ? {} : { onUnavailable: () => sentry.captureRateLimitUnavailable() }),
  });
}

/** The settings `@acme/email` takes. */
function buildEmailOptions(env: NodeJS.ProcessEnv, budgets: OutboundBudgets) {
  const brevo = loadBrevoEnv(env);
  return { brevo: brevo && { ...budgets.brevo, ...brevo }, delivery: budgets.emailDelivery };
}

/** Names each protection a hosted API runs without. The settings are optional so that a first deploy can start. */
function warnMissingProtections(
  hosted: boolean,
  protections: Readonly<Record<string, unknown>>,
  logger: ReturnType<typeof createLogger>,
) {
  if (!hosted) return;
  for (const [name, setting] of Object.entries(protections)) {
    if (setting === undefined) logger.warn(`${name} is not configured. The hosted API runs without it.`);
  }
}

function loadWebhookOptions(env: NodeJS.ProcessEnv, budgets: OutboundBudgets) {
  const clerk = loadClerkWebhookEnv(env);
  const dodo = loadDodoWebhookEnv(env);
  return {
    clerkWebhook: clerk && { ...clerk, ...budgets.clerkWebhook },
    dodoWebhook: dodo && { ...dodo, ...budgets.dodoWebhook },
  };
}

function loadRuntimeDependencies(
  env: NodeJS.ProcessEnv,
  settings: ReturnType<typeof loadApiEnv>,
  budgets: OutboundBudgets,
  logger: ReturnType<typeof createLogger>,
) {
  const sentry = buildSentryReporter(env, settings.release, budgets, logger);
  const rateLimiter = buildRateLimiter(env, budgets, logger, sentry);
  const webhooks = loadWebhookOptions(env, budgets);
  const workspaceProxySecret = parseWorkspaceProxySecretEnv(env);
  const email = buildEmailOptions(env, budgets);
  const billing = configureBilling(loadDodoKey(env), budgets, logger);
  return { sentry, rateLimiter, webhooks, workspaceProxySecret, email, billing };
}

function buildStartupOptions(
  settings: ReturnType<typeof loadApiEnv>,
  publicSettings: ReturnType<typeof loadPublicSettingsEnv>,
  budgets: OutboundBudgets,
  deps: ReturnType<typeof loadRuntimeDependencies> & {
    settingsBucket: ReturnType<typeof loadSettingsBucketEnv>;
    logger: ReturnType<typeof createLogger>;
  },
) {
  return {
    workspaceOrigin: settings.api.workspaceOrigin,
    productSettings: settings.api.productSettings,
    requireDurableCopy: settings.api.profile !== "local",
    publicSettingsCopyFile: publicSettings.PUBLIC_SETTINGS_COPY_FILE,
    publicSettingsBucket: deps.settingsBucket && { binding: deps.settingsBucket, ...budgets.r2 },
    billing: deps.billing,
    settingsDelivery: budgets.settingsDelivery,
    siteOrigin: publicSettings.PUBLIC_SITE_ORIGIN,
    emailChangeSignInWindowSeconds: budgets.emailChange.emailChangeSignInWindowSeconds,
    staffAuthorization: { operationsTenantId: settings.operationsTenantId, ...budgets.staffAuthorization },
    release: settings.release,
    trustProxy: settings.trustProxy,
    ...deps.webhooks,
    workspaceAuth: configureWorkspaceAuth(settings, budgets, deps.logger),
    rateLimiter: deps.rateLimiter,
    workspaceProxySecret: deps.workspaceProxySecret,
    sentry: deps.sentry,
  };
}

/**
 * Everything `start` reads from the environment, read once: where to listen, the database settings and the
 * options `createApi` takes. The caller opens the database, so reading the environment holds no connection.
 */
export function loadApiStartup(env: NodeJS.ProcessEnv, logger: ReturnType<typeof createLogger> = createLogger()) {
  const settings = loadApiEnv(env);
  const publicSettings = loadPublicSettingsEnv(env);
  const budgets = loadOutboundBudgets(env);
  const settingsBucket = loadSettingsBucketEnv(env, isHosted(env));
  const deps = loadRuntimeDependencies(env, settings, budgets, logger);
  warnMissingProtections(
    isHosted(env),
    {
      "Rate limiting": deps.rateLimiter,
      "The Clerk webhook": deps.webhooks.clerkWebhook,
      "The workspace proxy secret": deps.workspaceProxySecret,
      "Billing (Dodo)": deps.billing,
      "The Dodo webhook": deps.webhooks.dodoWebhook,
      "Email delivery (Brevo)": deps.email.brevo,
    },
    logger,
  );
  return {
    listen: { host: settings.api.host, port: settings.api.port },
    database: settings.database,
    email: deps.email,
    options: buildStartupOptions(settings, publicSettings, budgets, { ...deps, settingsBucket, logger }),
  };
}

export type SignalHost = {
  once(event: "SIGINT" | "SIGTERM", listener: () => void): unknown;
};

/** Closes the API once, on the first SIGINT or SIGTERM. */
export function bindShutdown(
  api: { close(): Promise<unknown>; log: { error(message: string): void } },
  signals: SignalHost,
) {
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    void (async () => {
      try {
        await api.close();
      } catch {
        api.log.error("API shutdown failed");
        process.exitCode = 1;
      }
    })();
  };
  signals.once("SIGINT", close);
  signals.once("SIGTERM", close);
}
