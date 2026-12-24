import type { FastifyBaseLogger, FastifyInstance, FastifyRequest, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { EventStateSource } from "./event-stream.ts";

export const EVENT_STREAM_PATH = "/internal/events/stream";
export const EVENT_STATE_PATH = "/internal/events/state";

const cursorParamSchema = z.string().regex(/^\d+$/u).transform(Number);

const cursorQuerySchema = z.object({ cursor: z.string().optional() });

function parseLastCursor(request: FastifyRequest): number | undefined {
  const header = request.headers["last-event-id"];
  const parsedQuery = cursorQuerySchema.safeParse(request.query);
  const queryCursor = parsedQuery.success ? parsedQuery.data.cursor : undefined;
  const candidate = typeof header === "string" ? header.trim() : queryCursor;
  if (candidate === undefined) return undefined;
  const parsed = cursorParamSchema.safeParse(candidate);
  return parsed.success ? parsed.data : undefined;
}

function formatSseMessage(id: number, event: "state" | "update", data: unknown): string {
  return `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function replayStream<TState>(response: ServerResponse, source: EventStateSource<TState>, cursor?: number) {
  const recovery = source.readFrom(cursor);
  if (recovery.kind === "reset") {
    response.write(formatSseMessage(recovery.snapshot.cursor, "state", recovery.snapshot));
  } else if (recovery.events.length === 0) {
    response.flushHeaders();
  } else {
    for (const item of recovery.events) {
      response.write(formatSseMessage(item.cursor, "update", item));
    }
  }
}

export function registerEventStreamRoutes<TState, TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  source: EventStateSource<TState>,
): void {
  const streams = new Set<ServerResponse>();
  api.addHook("preClose", (done) => {
    for (const stream of streams) stream.end();
    done();
  });

  api.get(EVENT_STATE_PATH, (_request, reply) => {
    reply.header("cache-control", "no-store");
    return source.snapshot();
  });

  api.get(EVENT_STREAM_PATH, (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      connection: "close",
      "x-accel-buffering": "no",
    });
    replayStream(reply.raw, source, parseLastCursor(request));
    const unsubscribe = source.subscribe((update) => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(formatSseMessage(update.cursor, "update", update));
      }
    });
    streams.add(reply.raw);
    reply.raw.once("close", () => {
      streams.delete(reply.raw);
      unsubscribe();
    });
  });
}
