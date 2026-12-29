import { createHash } from "node:crypto";
import { ValidationFailure } from "@acme/errors";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";

export function parseRawJsonBody(rawBody: Buffer): unknown {
  try {
    return JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["body"] });
  }
}

export function sha256Hex(rawBody: Buffer): string {
  return createHash("sha256").update(rawBody).digest("hex");
}

/** Registers a POST route that keeps the unparsed JSON bytes for webhook signature verification. */
export function registerRawJsonPost<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  path: string,
  handler: (rawBody: Buffer, request: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
): void {
  api.register((scope, _options, done) => {
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_request, body, parseDone) => {
      parseDone(null, body);
    });
    scope.post(path, async (request, reply) => {
      reply.header("cache-control", "no-store");
      if (!Buffer.isBuffer(request.body)) {
        throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["body"] });
      }
      return handler(request.body, request, reply);
    });
    done();
  });
}
