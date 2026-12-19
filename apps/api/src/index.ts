import { createLogger } from "@acme/logger";
import Fastify, { LogController } from "fastify";
import { z } from "zod";
import { localStack as local } from "@acme/local-stack";

export const portSchema = z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(65535));

export type Api = {
  listen(options: { host: string; port: number }): Promise<unknown>;
  close(): Promise<unknown>;
  log: { error(message: string): void };
};

type SignalHost = {
  once(event: "SIGINT" | "SIGTERM", listener: () => void): unknown;
};

export function createApi(logger = createLogger()) {
  const api = Fastify({
    loggerInstance: logger,
    logController: new LogController({ disableRequestLogging: true }),
  });
  api.get("/healthz", () => ({ status: "ok" }));
  return api;
}

export async function start(
  api: Api = createApi(),
  env: NodeJS.ProcessEnv = process.env,
  signals: SignalHost = process,
) {
  try {
    const port = portSchema.safeParse(env["PORT"] ?? String(local.ports.api));
    if (!port.success) throw new Error("Invalid PORT. Supply a decimal port from 1 to 65535.");
    await api.listen({ host: local.host, port: port.data });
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
  } catch (error) {
    api.log.error(error instanceof Error ? error.message : "API startup failed");
    process.exitCode = 1;
    try {
      await api.close();
    } catch {
      api.log.error("API shutdown failed");
    }
  }
}

if (import.meta.main) await start();
