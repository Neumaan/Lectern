import { createLogger } from "@acme/logger";
import Fastify, { LogController } from "fastify";
import { z } from "zod";
import local from "../../../config/local-stack.json" with { type: "json" };

const portSchema = z.string().regex(/^\d+$/u).transform(Number).pipe(z.number().int().min(1).max(65535));

export function createApi() {
  const api = Fastify({
    loggerInstance: createLogger(),
    logController: new LogController({ disableRequestLogging: true }),
  });
  api.get("/healthz", () => ({ status: "ok" }));
  return api;
}

async function start() {
  const api = createApi();
  try {
    const port = portSchema.safeParse(process.env["PORT"] ?? String(local.ports.api));
    if (!port.success) throw new Error("Invalid PORT. Supply a decimal port from 1 to 65535.");
    await api.listen({ host: local.host, port: port.data });
    const close = () => {
      void api.close().catch(() => {
        api.log.error("API shutdown failed");
        process.exitCode = 1;
      });
    };
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
  } catch (error) {
    api.log.error(error instanceof Error ? error.message : "API startup failed");
    process.exitCode = 1;
    await api.close();
  }
}

if (import.meta.main) await start();
