import { contract, privateRpcPrefix, workspaceRpcMethods } from "@acme/api-contract";
import type { AccountDirectory, StaffMembershipCheck, WorkspaceAuth } from "@acme/auth";
import {
  defaultLimits,
  defaultProductSettings,
  limitsFor,
  localOrigins,
  portSchema,
  projectPublicBranding,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  projectPublicSettings,
  projectPublicTheme,
  publicBrandingPath,
  publicContentPath,
  releaseIdentityHeader,
  publicContentSchema,
  publicFeaturesPath,
  publicFeaturesSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
  type ProductSettings,
} from "@acme/config";
import { createDatabase, formatDatabaseError, listStaffPermissions, type Database } from "@acme/db";
import type { UserId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { implement, type AnyRouter } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import Fastify, {
  LogController,
  type FastifyBaseLogger,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type RawServerDefault,
} from "fastify";
import { createAccountDirectory } from "./account-directory.ts";
import { registerAccountPreferencesRoutes } from "./account-preferences-routes.ts";
import { registerClerkWebhookRoutes, type ClerkWebhookOptions } from "./clerk-webhook-routes.ts";
import { registerConfigRoutes } from "./config-routes.ts";
import type { EventStateSource } from "./event-stream.ts";
import { registerEventStreamRoutes } from "./event-stream-routes.ts";
import { resolveRequestId, sendSanitizedFastifyError, type ApiRequestContext } from "./error-handler.ts";
import { bindShutdown, loadApiStartup, type SignalHost } from "./api-startup.ts";
import { livenessPath, readinessHandler, readinessPath } from "./probes.ts";
import { createApiRateLimits, type ApiRateLimits, type RateLimiter } from "./rate-limit.ts";
import { applyCors, isPrivateRequest, registerPrivateRoutes } from "./request-policy.ts";
import {
  createDurablePublicSettingsStore,
  createMemoryPublicSettingsStore,
  unconfiguredPublicSettingsStore,
  type DurableCopyTarget,
  type PublicSettingsStore,
} from "./public-settings-store.ts";
import { handleRpcRequest, sanitizeRpcError } from "./rpc-routes.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";
import { createStaffAuthorizer, type StaffAuthorizationOptions } from "./staff-authorization.ts";
import { registerWebhookRoutes, type LocalWebhookHarness } from "./webhook-routes.ts";
import type { SentryReporter } from "./sentry.ts";

export { portSchema };

export type Api = {
  listen(options: { host: string; port: number }): Promise<unknown>;
  close(): Promise<unknown>;
  log: { error(message: string): void };
};

/** A durable copy comes with its delivery budget, so no caller configures one without the other. */
type PublicSettingsCopyOptions =
  | { publicSettingsCopyFile?: never; publicSettingsBucket?: never; settingsDelivery?: never }
  | DurableCopyTarget;

export type ApiOptions = PublicSettingsCopyOptions & {
  workspaceOrigin?: string;
  siteOrigin?: string | undefined;
  publicSettingsStore?: PublicSettingsStore;
  /** Serve only a durable copy. Without one, bootstrap is unavailable instead of using `productSettings`. */
  requireDurableCopy?: boolean;
  productSettings?: ProductSettings;
  extraRouter?: Record<string, AnyRouter>;
  database?: Database;
  emailChangeSignInWindowSeconds?: number | undefined;
  staffAuthorization?: StaffAuthorizationOptions | undefined;
  /** The commit this process was built from, sent on every response. */
  release?: string | undefined;
  webhookHarness?: LocalWebhookHarness;
  clerkWebhook?: ClerkWebhookOptions | undefined;
  eventStreamSource?: EventStateSource<unknown>;
  workspaceAuth?: ((accounts: AccountDirectory, isStaff?: StaffMembershipCheck) => WorkspaceAuth) | undefined;
  rateLimiter?: RateLimiter | undefined;
  sentry?: SentryReporter | undefined;
};

const publicSitePaths = new Set([
  publicBrandingPath,
  publicContentPath,
  publicFeaturesPath,
  publicLocalizationPath,
]);
const noStorePaths = new Set([...publicSitePaths, ...workspaceRpcMethods.keys(), livenessPath, readinessPath]);

function requiresNoStore(path: string, matchedRoute: string | undefined) {
  return noStorePaths.has(path) || (matchedRoute !== undefined && noStorePaths.has(matchedRoute));
}

function createRouter(store: PublicSettingsStore, extraRouter?: Record<string, AnyRouter>) {
  const os = implement(contract).$context<ApiRequestContext>();
  const readSettings = async () => (await store.read()).settings;
  return {
    ...extraRouter,
    ...os.router({
      workspace: {
        bootstrap: os.workspace.bootstrap.handler(async () => projectPublicSettings(await readSettings())),
        theme: os.workspace.theme.handler(async () => projectPublicTheme(await readSettings())),
        content: os.workspace.content.handler(async () => projectPublicContent(await readSettings())),
        features: os.workspace.features.handler(async () => projectPublicFeatures(await readSettings())),
        localization: os.workspace.localization.handler(async () =>
          projectPublicLocalization(await readSettings()),
        ),
      },
    }),
  };
}

function createRpcHandler(store: PublicSettingsStore, extraRouter?: Record<string, AnyRouter>) {
  return new RPCHandler<ApiRequestContext>(createRouter(store, extraRouter), {
    interceptors: [sanitizeRpcError],
  });
}

function publicRequestHook(options: ApiOptions, handler: ReturnType<typeof createRpcHandler>) {
  const workspaceOrigin = options.workspaceOrigin ?? localOrigins.workspace;
  const siteOrigin = options.siteOrigin ?? workspaceOrigin;
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const path = request.url.split("?", 1)[0] ?? "";
    const route = request.routeOptions.url;
    const privateRequest = isPrivateRequest(path);
    if (options.release !== undefined) reply.header(releaseIdentityHeader, options.release);
    if (privateRequest || requiresNoStore(path, route)) reply.header("cache-control", "no-store");
    if (route === readinessPath) return undefined;
    const isPublicSitePath = publicSitePaths.has(path);
    const privateRpc = path === privateRpcPrefix || path.startsWith(`${privateRpcPrefix}/`);
    const allowedOrigin = privateRpc ? undefined : isPublicSitePath ? siteOrigin : workspaceOrigin;
    if (applyCors(request, reply, allowedOrigin, privateRequest)) return reply;
    if (request.url.startsWith("/rpc/") && (await handleRpcRequest(handler, path, request, reply))) return reply;
    return undefined;
  };
}

function resolvePublicSettingsStore(
  options: ApiOptions,
  logger: ReturnType<typeof createLogger>,
): PublicSettingsStore {
  if (options.publicSettingsStore !== undefined) return options.publicSettingsStore;
  const durable = options.settingsDelivery && createDurablePublicSettingsStore(options, logger);
  if (durable !== undefined) return durable;
  if (options.requireDurableCopy === true) return unconfiguredPublicSettingsStore;
  return createMemoryPublicSettingsStore(options.productSettings ?? defaultProductSettings);
}

function registerPublicRoutes(
  api: { get(path: string, handler: () => Promise<unknown>): unknown },
  store: PublicSettingsStore,
) {
  api.get(publicBrandingPath, async () => {
    const { settings } = await store.read();
    return projectPublicBranding(settings);
  });
  api.get(publicContentPath, async () => {
    const { settings } = await store.read();
    return publicContentSchema.parse(projectPublicContent(settings));
  });
  api.get(publicFeaturesPath, async () => {
    const { settings } = await store.read();
    return publicFeaturesSchema.parse(projectPublicFeatures(settings));
  });
  api.get(publicLocalizationPath, async () => {
    const { settings } = await store.read();
    return publicLocalizationSchema.parse(projectPublicLocalization(settings));
  });
}

function registerOptionalRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  store: PublicSettingsStore,
  options: ApiOptions,
  auth: WorkspaceAuth | undefined,
  rateLimits?: ApiRateLimits,
) {
  if (options.database) {
    const service = createRuntimeSettingsService({ database: options.database, publicCopy: store });
    const staffAuthorization = options.staffAuthorization ?? {
      operationsTenantId: undefined,
      ...limitsFor("staffAuthorization", defaultLimits),
    };
    registerConfigRoutes(
      api,
      service,
      createStaffAuthorizer(options.database, auth, staffAuthorization),
      rateLimits,
    );
  }
  if (options.webhookHarness?.enabled && options.database) {
    registerWebhookRoutes(api, options.database, options.webhookHarness);
  }
  if (options.clerkWebhook && options.database) {
    registerClerkWebhookRoutes(api, options.database, options.clerkWebhook);
  }
  if (options.eventStreamSource) {
    registerEventStreamRoutes(api, options.eventStreamSource);
  }
}

export function createApi(logger = createLogger(), options: ApiOptions = {}) {
  const store = resolvePublicSettingsStore(options, logger);
  const api = Fastify({
    loggerInstance: logger,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: (request) => resolveRequestId(request.headers),
  });
  api.setErrorHandler((error, request, reply) => sendSanitizedFastifyError(error, request.id, request.log, reply));
  if (options.sentry !== undefined) {
    const sentry = options.sentry;
    api.addHook("onResponse", (request, reply, done) => {
      sentry.capture(request.id, reply.statusCode);
      done();
    });
    api.addHook("onClose", () => sentry.close());
  }
  api.addHook("onRequest", publicRequestHook(options, createRpcHandler(store, options.extraRouter)));
  registerPublicRoutes(api, store);
  const operationsTenantId = options.staffAuthorization?.operationsTenantId;
  const database = options.database;
  const isStaff: StaffMembershipCheck | undefined =
    database !== undefined && operationsTenantId !== undefined
      ? async (userId: UserId) =>
          (await database.withTenant(operationsTenantId, (tx) => listStaffPermissions(tx, userId))).length > 0
      : undefined;
  const auth =
    database !== undefined ? options.workspaceAuth?.(createAccountDirectory(database, store), isStaff) : undefined;
  const rateLimits = options.rateLimiter ? createApiRateLimits(options.rateLimiter, store) : undefined;
  registerPrivateRoutes(api, auth, rateLimits);
  registerOptionalRoutes(api, store, options, auth, rateLimits);
  api.get(livenessPath, () => ({ status: "ok" }));
  const authorizeStaff =
    options.database && options.staffAuthorization
      ? createStaffAuthorizer(options.database, auth, options.staffAuthorization)
      : undefined;
  api.get(readinessPath, readinessHandler(options.database, authorizeStaff));
  let draining = false;
  api.addHook("preClose", (done) => {
    draining = true;
    done();
  });
  api.addHook("onSend", (_request, reply, payload, done) => {
    if (draining) reply.header("connection", "close");
    done(null, payload);
  });
  if (options.database) {
    const database = options.database;
    registerAccountPreferencesRoutes(
      api,
      database,
      store,
      auth,
      options.emailChangeSignInWindowSeconds ?? defaultLimits.emailChangeSignInWindowSeconds,
    );
    api.addHook("onClose", async () => {
      await database.close();
    });
  }
  return api;
}

/** What only the running process holds. Every setting still comes from the environment. */
type ProcessResources = { database?: Database };

/** The API that `start` serves, composed from the environment and `resources` alone. */
function createApiFromEnv(env: NodeJS.ProcessEnv, logger = createLogger(), resources: ProcessResources = {}) {
  const startup = loadApiStartup(env, logger);
  const database = resources.database ?? createDatabase(startup.database, undefined, logger);
  return { api: createApi(logger, { ...startup.options, database }), listen: startup.listen };
}

/** Serves the API from the environment. `resources` are what only the process holds, as `createApiFromEnv` takes. */
export async function start(
  api?: Api,
  env: NodeJS.ProcessEnv = process.env,
  signals: SignalHost = process,
  resources: ProcessResources = {},
) {
  let instance = api;
  const logger = createLogger();
  try {
    const built =
      api === undefined
        ? createApiFromEnv(env, logger, resources)
        : { api, listen: loadApiStartup(env, logger).listen };
    instance = built.api;
    await instance.listen(built.listen);
    bindShutdown(instance, signals);
  } catch (error) {
    (instance?.log ?? logger).error(formatDatabaseError(error, "API startup failed"));
    process.exitCode = 1;
    if (instance) {
      try {
        await instance.close();
      } catch {
        instance.log.error("API shutdown failed");
      }
    }
  }
}

if (import.meta.main) await start();
