import type { WorkspaceAuth } from "@acme/auth";
import type { BillingSettings } from "@acme/billing";
import type { ProductSettings } from "@acme/config";
import type { Database } from "@acme/db";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { registerAccountPreferencesRoutes } from "./account-preferences-routes.ts";
import { registerBillingInvoiceRoutes } from "./billing-invoice-routes.ts";
import type { BillingNotices } from "./billing-notices.ts";
import { createBillingAddressSync, createBillingRouter } from "./billing-routes.ts";
import { attachBillingDailyTimer, createCatalogPublishedHook } from "./billing-runtime.ts";
import { registerClerkWebhookRoutes, type ClerkWebhookOptions } from "./clerk-webhook-routes.ts";
import { registerConfigRoutes } from "./config-routes.ts";
import { registerDodoWebhookRoutes, type DodoWebhookOptions } from "./dodo-webhook-routes.ts";
import type { EventStateSource } from "./event-stream.ts";
import { registerEventStreamRoutes } from "./event-stream-routes.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";
import type { ApiRateLimits } from "./rate-limit.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";
import type { SentryReporter } from "./sentry.ts";
import type { StaffAuthorizationOptions, StaffAuthorizer } from "./staff-authorization.ts";
import { registerWebhookRoutes, type LocalWebhookHarness } from "./webhook-routes.ts";

type ApiFastify<TLogger extends FastifyBaseLogger> = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse,
  TLogger
>;

export type ApiRouteOptions = {
  workspaceOrigin?: string;
  billing?: BillingSettings | undefined;
  productSettings?: ProductSettings;
  database?: Database;
  emailChangeSignInWindowSeconds?: number | undefined;
  staffAuthorization?: StaffAuthorizationOptions | undefined;
  webhookHarness?: LocalWebhookHarness;
  clerkWebhook?: ClerkWebhookOptions | undefined;
  dodoWebhook?: DodoWebhookOptions | undefined;
  eventStreamSource?: EventStateSource<unknown>;
  sentry?: SentryReporter | undefined;
};

type DatabaseRouteDeps = {
  store: PublicSettingsStore;
  auth: WorkspaceAuth | undefined;
  billingNotices: BillingNotices | undefined;
  rateLimits: ApiRateLimits | undefined;
};

type OptionalRouteContext = Omit<DatabaseRouteDeps, "auth"> & {
  options: ApiRouteOptions;
  authorizeStaff: StaffAuthorizer | undefined;
};

function registerConfigRoutesIfStaff<TLogger extends FastifyBaseLogger>(
  api: ApiFastify<TLogger>,
  database: Database,
  ctx: OptionalRouteContext,
) {
  const { store, options, authorizeStaff, rateLimits, billingNotices } = ctx;
  if (!authorizeStaff) return;
  const operationsTenantId = options.staffAuthorization?.operationsTenantId;
  const { billing } = options;
  const onCatalogPublished =
    billing !== undefined && operationsTenantId !== undefined
      ? createCatalogPublishedHook({
          database,
          operationsTenantId,
          store,
          billing,
          billingNotices,
          logger: api.log,
        })
      : undefined;
  const settings = createRuntimeSettingsService({
    database,
    publicCopy: store,
    initial: options.productSettings,
    billing,
    onCatalogPublished,
    logger: api.log,
  });
  registerConfigRoutes(api, settings, authorizeStaff, rateLimits);
}

export function registerOptionalRoutes<TLogger extends FastifyBaseLogger>(
  api: ApiFastify<TLogger>,
  ctx: OptionalRouteContext,
): void {
  const { options, billingNotices } = ctx;
  if (options.eventStreamSource) registerEventStreamRoutes(api, options.eventStreamSource);
  const { database, billing } = options;
  if (!database) return;
  registerConfigRoutesIfStaff(api, database, ctx);
  if (options.webhookHarness?.enabled) registerWebhookRoutes(api, database, options.webhookHarness);
  if (options.clerkWebhook) {
    registerClerkWebhookRoutes(api, database, {
      ...options.clerkWebhook,
      ...(billing !== undefined ? { accountBan: billing } : {}),
    });
  }
  if (options.dodoWebhook && billing) {
    registerDodoWebhookRoutes(api, database, { ...options.dodoWebhook, billingNotices }, billing);
  }
}

export function registerDatabaseRoutes<TLogger extends FastifyBaseLogger>(
  api: ApiFastify<TLogger>,
  options: ApiRouteOptions,
  { store, auth, billingNotices, rateLimits }: DatabaseRouteDeps,
): void {
  const { database } = options;
  if (database === undefined) return;
  const operationsTenantId = options.staffAuthorization?.operationsTenantId;
  const billingOptions = {
    database,
    operationsTenantId,
    settingsStore: store,
    auth,
    billing: options.billing,
    workspaceOrigin: options.workspaceOrigin,
    billingNotices,
  };
  registerBillingInvoiceRoutes(api, { database, dodo: options.billing?.dodo, rateLimits });
  if (options.billing !== undefined && operationsTenantId !== undefined) {
    attachBillingDailyTimer(api, {
      database,
      operationsTenantId,
      store,
      billing: options.billing,
      billingNotices,
      sentry: options.sentry,
      logger: api.log,
    });
  }
  registerAccountPreferencesRoutes(api, {
    database,
    billing: createBillingRouter(billingOptions),
    syncBillingAddress: createBillingAddressSync(billingOptions),
    settingsStore: store,
    auth,
    emailChangeSignInWindowSeconds: options.emailChangeSignInWindowSeconds,
  });
  api.addHook("onClose", () => database.close());
}
