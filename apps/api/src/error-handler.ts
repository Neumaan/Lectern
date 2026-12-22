import { randomUUID } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import {
  INTERNAL_ERROR_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  publicErrorPayloadSchema,
  type PublicErrorPayload,
  type PublicFieldIssue,
} from "@acme/api-contract";
import { ORPCError, ValidationError } from "@orpc/server";
import type { FastifyReply } from "fastify";

export type ApiRequestContext = {
  requestId: string;
  log: { error(bindings: { errCode: string; requestId: string }, message: string): void };
};

const safeRequestIdPattern = /^[A-Za-z0-9._-]{1,64}$/u;

export function resolveRequestId(headers: IncomingHttpHeaders, generateId: () => string = randomUUID): string {
  const header = headers["x-request-id"];
  if (typeof header === "string" && safeRequestIdPattern.test(header)) {
    return header;
  }
  return generateId();
}

function formatIssuePath(path: PropertyKey[] | undefined): string {
  if (!path || path.length === 0) return "form";
  return path
    .map((segment) => {
      if (typeof segment === "number") return String(segment);
      if (typeof segment === "string" && /^[A-Za-z0-9_-]{1,64}$/u.test(segment)) return segment;
      return "field";
    })
    .join(".");
}

function extractPublicIssues(cause: unknown): PublicFieldIssue[] | undefined {
  if (!(cause instanceof ValidationError)) return undefined;
  const issues = cause.issues.map((issue) => {
    const path = formatIssuePath(
      issue.path?.map((segment) => (typeof segment === "object" ? segment.key : segment)),
    );
    return {
      path,
      message:
        path === "form"
          ? "Check the submitted values and try again."
          : "Check this field and enter a valid value.",
    };
  });
  return issues.length > 0 ? issues : undefined;
}

export function mapErrorToPublicPayload(
  error: unknown,
  requestId: string,
): {
  status: number;
  orpcCode: "BAD_REQUEST" | "INTERNAL_SERVER_ERROR";
  payload: PublicErrorPayload;
} {
  if (error instanceof ORPCError && error.code === "BAD_REQUEST") {
    const issues = extractPublicIssues(error.cause);
    const candidate =
      issues === undefined
        ? { code: "VALIDATION_ERROR" as const, message: VALIDATION_ERROR_MESSAGE, requestId }
        : { code: "VALIDATION_ERROR" as const, message: VALIDATION_ERROR_MESSAGE, requestId, issues };
    return {
      status: 400,
      orpcCode: "BAD_REQUEST",
      payload: publicErrorPayloadSchema.parse(candidate),
    };
  }
  return {
    status: 500,
    orpcCode: "INTERNAL_SERVER_ERROR",
    payload: publicErrorPayloadSchema.parse({
      code: "INTERNAL_ERROR",
      message: INTERNAL_ERROR_MESSAGE,
      requestId,
    }),
  };
}

function mapAndLogError(error: unknown, requestId: string, log: ApiRequestContext["log"]) {
  const mapped = mapErrorToPublicPayload(error, requestId);
  log.error({ errCode: mapped.payload.code, requestId }, "Request failed");
  return mapped;
}

export function toSanitizedOrpcError(
  error: unknown,
  context: ApiRequestContext,
): ORPCError<string, PublicErrorPayload> {
  const mapped = mapAndLogError(error, context.requestId, context.log);
  return new ORPCError(mapped.orpcCode, {
    status: mapped.status,
    message: mapped.payload.message,
    data: mapped.payload,
  });
}

export function sendSanitizedFastifyError(
  error: unknown,
  requestId: string,
  log: ApiRequestContext["log"],
  reply: FastifyReply,
) {
  const mapped = mapAndLogError(error, requestId, log);
  return reply.code(mapped.status).send(mapped.payload);
}
