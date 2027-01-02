import { staffConsoleAccessPath, workspaceRpcMethods } from "@acme/api-contract";
import type { AccountDirectory, StaffMembershipCheck, WorkspaceAuth } from "@acme/auth";
import { defaultProductSettings, portSchema, type ApiTrustProxy } from "@acme/config";
import { createDatabase, formatDatabaseError, listStaffPermissions, type Database } from "@acme/db";
import type { UserId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import type { AnyRouter } from "@orpc/server";
import type { IncomingMessage, ServerResponse } from "node:http";
import Fastify, {
  LogController,
  type FastifyBaseLogger,
  type FastifyInstance,
  type RawServerDefault,
} from "fastify";
import { createAccountDirectory } from "./account-directory.ts";
import { registerDatabaseRoutes, registerOptionalRoutes, type ApiRouteOptions } from "./api-routes.ts";
import { bindShutdown, loadApiStartup, type SignalHost } from "./api-startup.ts";
import { createBillingNotices, type BillingEmailConfig } from "./billing-notices.ts";
import { resolveRequestId, sendSanitizedFastifyError } from "./error-handler.ts";
import { sendLabelProfile } from "./label-profile.ts";
import { livenessPath, readinessHandler, readinessPath } from "./probes.ts";
import {
  createPublicRequestHook,
  createPublicRpcHandler,
  publicSitePaths,
  registerPublicRoutes,
} from "./public-routes.ts";
import {
  createDurablePublicSettingsStore,
  createMemoryPublicSettingsStore,
  unconfiguredPublicSettingsStore,
  type DurableCopyTarget,
  type PublicSettingsStore,
} from "./public-settings-store.ts";
import { createApiRateLimits, type RateLimiter } from "./rate-limit.ts";
import { registerPrivateRoutes } from "./request-policy.ts";
import type { SentryReporter } from "./sentry.ts";
import { createStaffAuthorizer, staffConsoleAccessHandler } from "./staff-authorization.ts";

export { portSchema };

export type Api = {
  listen(options: { host: string; port: number }): Promise<unknown>;
  close(): Promise<unknown>;
  log: { error(message: string): void };
};

type PublicSettingsCopyOptions =
  | { publicSettingsCopyFile?: never; publicSettingsBucket?: never; settingsDelivery?: never }
  | DurableCopyTarget;

export type ApiOptions = PublicSettingsCopyOptions &
  ApiRouteOptions & {
    siteOrigin?: string | undefined;
    publicSettingsStore?: PublicSettingsStore;
    requireDurableCopy?: boolean;
    email?: BillingEmailConfig | undefined;
    extraRouter?: Record<string, AnyRouter>;
    release?: string | undefined;
    trustProxy?: ApiTrustProxy | undefined;
    workspaceAuth?: ((accounts: AccountDirectory, isStaff?: StaffMembershipCheck) => WorkspaceAuth) | undefined;
    rateLimiter?: RateLimiter | undefined;
    /** Proves that a forwarded client address came from the workspace server. */
    workspaceProxySecret?: string | undefined;
  };

type ApiFastify<TLogger extends FastifyBaseLogger> = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse,
  TLogger
>;

const noStorePaths = new Set([
  ...publicSitePaths,
  ...workspaceRpcMethods.keys(),
  livenessPath,
  readinessPath,
  staffConsoleAccessPath,
]);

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

function attachSentryHooks<TLogger extends FastifyBaseLogger>(api: ApiFastify<TLogger>, sentry?: SentryReporter) {
  if (sentry === undefined) return;
  api.addHook("onResponse", (request, reply, done) => {
    sentry.capture(request.id, reply.statusCode);
    done();
  });
  api.addHook("onClose", () => sentry.close());
}

function registerDrainHooks<TLogger extends FastifyBaseLogger>(api: ApiFastify<TLogger>) {
  let draining = false;
  api.addHook("preClose", (done) => {
    draining = true;
    done();
  });
  api.addHook("onSend", (_request, reply, payload, done) => {
    if (draining) reply.header("connection", "close");
    done(null, payload);
  });
}

function createStaffMembershipCheck(
  database: Database | undefined,
  options: ApiOptions,
): StaffMembershipCheck | undefined {
  const operationsTenantId = options.staffAuthorization?.operationsTenantId;
  if (database === undefined || operationsTenantId === undefined) return undefined;
  return async (userId: UserId) =>
    (await database.withTenant(operationsTenantId, (tx) => listStaffPermissions(tx, userId))).length > 0;
}

function createApiAuthAndAuthorizer(
  database: Database | undefined,
  store: PublicSettingsStore,
  options: ApiOptions,
) {
  const auth = database
    ? options.workspaceAuth?.(
        createAccountDirectory(database, store),
        createStaffMembershipCheck(database, options),
      )
    : undefined;
  const { staffAuthorization } = options;
  const staff =
    database && staffAuthorization ? createStaffAuthorizer(database, auth, staffAuthorization) : undefined;
  return { auth, staff };
}

export function createApi(logger = createLogger(), options: ApiOptions = {}) {
  const store = resolvePublicSettingsStore(options, logger);
  const api = Fastify({
    loggerInstance: logger,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: (request) => resolveRequestId(request.headers),
    ...(options.trustProxy === undefined ? {} : { trustProxy: options.trustProxy }),
  });
  api.setErrorHandler((error, request, reply) => sendSanitizedFastifyError(error, request.id, request.log, reply));
  attachSentryHooks(api, options.sentry);
  api.addHook("onSend", sendLabelProfile);
  const handler = createPublicRpcHandler(store, options.extraRouter);
  api.addHook(
    "onRequest",
    createPublicRequestHook({
      workspaceOrigin: options.workspaceOrigin,
      siteOrigin: options.siteOrigin,
      release: options.release,
      noStorePaths,
      handler,
    }),
  );
  registerPublicRoutes(api, store);
  const { auth, staff } = createApiAuthAndAuthorizer(options.database, store, options);
  const rateLimits =
    options.rateLimiter && createApiRateLimits(options.rateLimiter, store, options.workspaceProxySecret);
  registerPrivateRoutes(api, auth, rateLimits);
  const { database, email } = options;
  const billingNotices =
    database && email ? createBillingNotices({ database, settingsStore: store, logger, email }) : undefined;
  registerOptionalRoutes(api, { store, options, authorizeStaff: staff?.authorize, rateLimits, billingNotices });
  api.get(livenessPath, () => ({ status: "ok" }));
  api.get(readinessPath, readinessHandler(options.database, staff?.authorize, rateLimits));
  api.get(staffConsoleAccessPath, staffConsoleAccessHandler(staff?.consoleActor, rateLimits));
  registerDrainHooks(api);
  registerDatabaseRoutes(api, options, { store, auth, billingNotices, rateLimits });
  return api;
}

type ProcessResources = { database?: Database };

function createApiFromEnv(env: NodeJS.ProcessEnv, logger = createLogger(), resources: ProcessResources = {}) {
  const startup = loadApiStartup(env, logger);
  const database = resources.database ?? createDatabase(startup.database, undefined, logger);
  return {
    api: createApi(logger, { ...startup.options, email: startup.email, database }),
    listen: startup.listen,
  };
}

async function closeApiSafely(instance: Api | undefined): Promise<void> {
  if (!instance) return;
  try {
    await instance.close();
  } catch {
    instance.log.error("API shutdown failed");
  }
}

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
    await closeApiSafely(instance);
  }
}

if (import.meta.main) await start();
