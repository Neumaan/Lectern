import { createLogger } from "@acme/logger";
import { resolveEnvironment } from "@acme/config";
import { createRateLimiter } from "@acme/security";
import {
  loadApiEnv,
  loadClerkWebhookEnv,
  loadPublicSettingsEnv,
  loadSentryEnv,
  loadSettingsBucketEnv,
  loadUpstashEnv,
} from "./env.ts";
import { configureWorkspaceAuth, loadOutboundBudgets } from "./outbound-budgets.ts";
import { createSentryReporter } from "./sentry.ts";

/**
 * Everything `start` reads from the environment, read once: where to listen, the database settings and the
 * options `createApi` takes. The caller opens the database, so reading the environment holds no connection.
 */
export function loadApiStartup(env: NodeJS.ProcessEnv, logger: ReturnType<typeof createLogger> = createLogger()) {
  const settings = loadApiEnv(env);
  const publicSettings = loadPublicSettingsEnv(env);
  const budgets = loadOutboundBudgets(env);
  const settingsBucket = loadSettingsBucketEnv(env);
  const sentryConfig = loadSentryEnv(env);
  const upstash = loadUpstashEnv(env);
  const sentry =
    sentryConfig === undefined || settings.release === undefined
      ? undefined
      : createSentryReporter({
          ...sentryConfig,
          ...budgets.sentry,
          release: settings.release,
          environment: resolveEnvironment(env),
          warn: (message) => logger.warn(message),
        });
  const rateLimiter =
    upstash === undefined
      ? undefined
      : createRateLimiter({
          apiBaseUrl: upstash.apiBaseUrl,
          deadlineMs: budgets.upstash.deadlineMs,
          token: upstash.token,
          clock: () => Date.now(),
          logger,
          ...(sentry === undefined ? {} : { onUnavailable: () => sentry.captureRateLimitUnavailable() }),
        });
  return {
    listen: { host: settings.api.host, port: settings.api.port },
    database: settings.database,
    options: {
      workspaceOrigin: settings.api.workspaceOrigin,
      productSettings: settings.api.productSettings,
      requireDurableCopy: settings.api.profile !== "local",
      publicSettingsCopyFile: publicSettings.PUBLIC_SETTINGS_COPY_FILE,
      publicSettingsBucket: settingsBucket && { binding: settingsBucket, ...budgets.r2 },
      settingsDelivery: budgets.settingsDelivery,
      siteOrigin: publicSettings.PUBLIC_SITE_ORIGIN,
      emailChangeSignInWindowSeconds: budgets.emailChange.emailChangeSignInWindowSeconds,
      staffAuthorization: { operationsTenantId: settings.operationsTenantId, ...budgets.staffAuthorization },
      release: settings.release,
      clerkWebhook: loadClerkWebhookEnv(env),
      workspaceAuth: configureWorkspaceAuth(settings, budgets, logger),
      rateLimiter,
      sentry,
    },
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
