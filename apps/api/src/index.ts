import { contract, workspaceRpcMethods } from "@acme/api-contract";
import { createClerkSessionProvider, createClerkWorkspaceAuth, type WorkspaceAuth } from "@acme/auth";
import {
  defaultProductSettings,
  portSchema,
  projectPublicBranding,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  projectPublicSettings,
  projectPublicTheme,
  publicBrandingPath,
  publicContentPath,
  publicContentSchema,
  publicFeaturesPath,
  publicFeaturesSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
  type ProductSettings,
} from "@acme/config";
import { createDatabase, formatDatabaseError, type Database } from "@acme/db";
import { createLogger } from "@acme/logger";
import type { R2ObjectStoreOptions } from "@acme/storage";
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
import { localStack as local } from "@acme/local-stack";
import { registerConfigRoutes, type LocalOperatorHarness } from "./config-routes.ts";
import type { EventStateSource } from "./event-stream.ts";
import { registerEventStreamRoutes } from "./event-stream-routes.ts";
import {
  resolveRequestId,
  sendSanitizedFastifyError,
  toSanitizedOrpcError,
  type ApiRequestContext,
} from "./error-handler.ts";
import { loadApiEnv, loadPublicSettingsEnv, loadSettingsBucketEnv } from "./env.ts";
import { loadOutboundBudgets, type OutboundBudgets } from "./outbound-budgets.ts";
import { livenessPath, readinessHandler, readinessPath } from "./probes.ts";
import { applyCors, isPrivateRequest, registerPrivateRoutes } from "./request-policy.ts";
import {
  createDurablePublicSettingsStore,
  createMemoryPublicSettingsStore,
  unconfiguredPublicSettingsStore,
  type PublicSettingsStore,
} from "./public-settings-store.ts";
import { handleRpcRequest } from "./rpc-routes.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";
import { registerWebhookRoutes, type LocalWebhookHarness } from "./webhook-routes.ts";

export { portSchema };

export type Api = {
  listen(options: { host: string; port: number }): Promise<unknown>;
  close(): Promise<unknown>;
  log: { error(message: string): void };
};

export type ApiOptions = {
  workspaceOrigin?: string;
  siteOrigin?: string | undefined;
  publicSettingsCopyFile?: string | undefined;
  publicSettingsBucket?: R2ObjectStoreOptions | undefined;
  publicSettingsStore?: PublicSettingsStore;
  /** Serve only a durable copy. Without one, bootstrap is unavailable instead of using `productSettings`. */
  requireDurableCopy?: boolean;
  productSettings?: ProductSettings;
  extraRouter?: Record<string, AnyRouter>;
  database?: Database;
  readinessToken?: string | undefined;
  operatorHarness?: LocalOperatorHarness;
  webhookHarness?: LocalWebhookHarness;
  eventStreamSource?: EventStateSource<unknown>;
  workspaceAuth?: WorkspaceAuth | undefined;
};

type SignalHost = {
  once(event: "SIGINT" | "SIGTERM", listener: () => void): unknown;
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
    interceptors: [
      async (interceptor) => {
        try {
          return await interceptor.next();
        } catch (error) {
          throw toSanitizedOrpcError(error, interceptor.context);
        }
      },
    ],
  });
}

function publicRequestHook(options: ApiOptions, handler: ReturnType<typeof createRpcHandler>) {
  const workspaceOrigin = options.workspaceOrigin ?? `http://${local.host}:${local.ports.web}`;
  const siteOrigin = options.siteOrigin ?? workspaceOrigin;
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const path = request.url.split("?", 1)[0] ?? "";
    const route = request.routeOptions.url;
    const privateRequest = isPrivateRequest(path);
    if (privateRequest || requiresNoStore(path, route)) reply.header("cache-control", "no-store");
    if (route === readinessPath) return undefined;
    const isPublicSitePath = publicSitePaths.has(path);
    const allowedOrigin = isPublicSitePath ? siteOrigin : workspaceOrigin;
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
  const durable = createDurablePublicSettingsStore(options, logger);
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
) {
  if (options.operatorHarness?.enabled && options.database) {
    const service = createRuntimeSettingsService({ database: options.database, publicCopy: store });
    registerConfigRoutes(api, service, options.operatorHarness);
  }
  if (options.webhookHarness?.enabled && options.database) {
    registerWebhookRoutes(api, options.database, options.webhookHarness);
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
  api.addHook("onRequest", publicRequestHook(options, createRpcHandler(store, options.extraRouter)));
  registerPublicRoutes(api, store);
  registerPrivateRoutes(api, options.workspaceAuth);
  registerOptionalRoutes(api, store, options);
  api.get(livenessPath, () => ({ status: "ok" }));
  api.get(readinessPath, readinessHandler(options.database, options.readinessToken));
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
    api.addHook("onClose", async () => {
      await database.close();
    });
  }
  return api;
}

function bindShutdown(api: Api, signals: SignalHost) {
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

function configureWorkspaceAuth(
  settings: ReturnType<typeof loadApiEnv>,
  budgets: OutboundBudgets,
  logger: ReturnType<typeof createLogger>,
) {
  if (!settings.clerk) return undefined;
  const options = { ...settings.clerk, workspaceOrigin: settings.api.workspaceOrigin };
  const provider = createClerkSessionProvider({
    ...options,
    ...budgets.clerk,
    onInvalidToken: () => logger.debug("Clerk rejected the session token"),
    onProviderFailure: () => logger.warn("Clerk session service unavailable"),
  });
  return createClerkWorkspaceAuth({ ...options, ...budgets.workspaceSession }, provider);
}
export async function start(api?: Api, env: NodeJS.ProcessEnv = process.env, signals: SignalHost = process) {
  let instance = api;
  const logger = createLogger();
  try {
    const settings = loadApiEnv(env);
    const publicSettings = loadPublicSettingsEnv(env);
    const budgets = loadOutboundBudgets(env);
    const settingsBucket = loadSettingsBucketEnv(env);
    instance ??= createApi(logger, {
      workspaceOrigin: settings.api.workspaceOrigin,
      productSettings: settings.api.productSettings,
      requireDurableCopy: settings.api.profile !== "local",
      publicSettingsCopyFile: publicSettings.PUBLIC_SETTINGS_COPY_FILE,
      publicSettingsBucket: settingsBucket && { binding: settingsBucket, ...budgets.r2 },
      siteOrigin: publicSettings.PUBLIC_SITE_ORIGIN,
      database: createDatabase(settings.database, undefined, logger),
      readinessToken: settings.readinessToken,
      workspaceAuth: configureWorkspaceAuth(settings, budgets, logger),
    });
    await instance.listen({ host: settings.api.host, port: settings.api.port });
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
