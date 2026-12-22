import { FORBIDDEN_ORIGIN_MESSAGE, contract, publicErrorPayloadSchema } from "@acme/api-contract";
import { defaultProductSettings, portSchema, projectPublicSettings, type ProductSettings } from "@acme/config";
import { createDatabase, formatDatabaseError, type Database } from "@acme/db";
import { createLogger } from "@acme/logger";
import { implement, type AnyRouter } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fastify";
import Fastify, { LogController, type FastifyReply, type FastifyRequest } from "fastify";
import { localStack as local } from "@acme/local-stack";
import {
  resolveRequestId,
  sendSanitizedFastifyError,
  toSanitizedOrpcError,
  type ApiRequestContext,
} from "./error-handler.ts";
import { loadApiEnv } from "./env.ts";

export { portSchema };

export type Api = {
  listen(options: { host: string; port: number }): Promise<unknown>;
  close(): Promise<unknown>;
  log: { error(message: string): void };
};

export type ApiOptions = {
  workspaceOrigin?: string;
  productSettings?: ProductSettings;
  extraRouter?: Record<string, AnyRouter>;
  database?: Database;
};

type SignalHost = {
  once(event: "SIGINT" | "SIGTERM", listener: () => void): unknown;
};

function createRouter(productSettings: ProductSettings, extraRouter?: Record<string, AnyRouter>) {
  const os = implement(contract).$context<ApiRequestContext>();
  return {
    ...extraRouter,
    ...os.router({
      workspace: {
        bootstrap: os.workspace.bootstrap.handler(() => projectPublicSettings(productSettings)),
      },
    }),
  };
}

function applyCors(request: FastifyRequest, reply: FastifyReply, workspaceOrigin: string) {
  const origin = request.headers.origin;
  if (typeof origin !== "string") return false;
  if (origin !== workspaceOrigin) {
    const payload = publicErrorPayloadSchema.parse({
      code: "FORBIDDEN",
      message: FORBIDDEN_ORIGIN_MESSAGE,
      requestId: request.id,
    });
    void reply.code(403).send(payload);
    return true;
  }
  reply.header("access-control-allow-origin", workspaceOrigin);
  reply.header("vary", "origin");
  reply.header("access-control-allow-methods", "GET, POST, OPTIONS");
  reply.header("access-control-allow-headers", "content-type");
  if (request.method === "OPTIONS") {
    void reply.code(204).send();
    return true;
  }
  return false;
}

function createRpcHandler(productSettings: ProductSettings, extraRouter?: Record<string, AnyRouter>) {
  return new RPCHandler<ApiRequestContext>(createRouter(productSettings, extraRouter), {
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

export function createApi(logger = createLogger(), options: ApiOptions = {}) {
  const workspaceOrigin = options.workspaceOrigin ?? `http://${local.host}:${local.ports.web}`;
  const productSettings = options.productSettings ?? defaultProductSettings;
  const handler = createRpcHandler(productSettings, options.extraRouter);
  const api = Fastify({
    loggerInstance: logger,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: (request) => resolveRequestId(request.headers),
  });
  api.setErrorHandler((error, request, reply) => sendSanitizedFastifyError(error, request.id, request.log, reply));
  api.addHook("onRequest", async (request, reply) => {
    if (applyCors(request, reply, workspaceOrigin)) return reply;
    if (request.url.startsWith("/rpc/")) {
      const context: ApiRequestContext = { requestId: request.id, log: request.log };
      const { matched } = await handler.handle(request, reply, { prefix: "/rpc", context });
      if (matched) return reply;
    }
    return undefined;
  });
  api.get("/healthz", () => ({ status: "ok" }));
  api.get("/readyz", async (_request, reply) => {
    if (!options.database) {
      return reply.code(503).send({ status: "unavailable", reason: "NOT_CONFIGURED" });
    }
    const readiness = await options.database.checkReadiness();
    if (readiness.status === "ready") return { status: "ready" };
    return reply.code(503).send({ status: "unavailable", reason: readiness.reason });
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
  const close = () => {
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

export async function start(api?: Api, env: NodeJS.ProcessEnv = process.env, signals: SignalHost = process) {
  let instance = api;
  const logger = createLogger();
  try {
    const settings = loadApiEnv(env);
    instance ??= createApi(logger, {
      workspaceOrigin: settings.api.workspaceOrigin,
      productSettings: settings.api.productSettings,
      database: createDatabase(settings.database, undefined, logger),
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
