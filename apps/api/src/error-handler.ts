import { randomUUID } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import {
  FIELD_ISSUE_MESSAGE,
  FORBIDDEN_ACTION_MESSAGE,
  INTERNAL_ERROR_MESSAGE,
  RECORD_NOT_FOUND_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_UNAVAILABLE_MESSAGE,
  publicErrorPayloadSchema,
  serviceErrorPayloadSchema,
  type PublicErrorPayload,
  type PublicFieldIssue,
  type ServiceErrorPayload,
} from "@acme/api-contract";
import { ConfigConflictFailure, StaleWriteFailure, WebhookConflictFailure } from "@acme/db";
import {
  ForbiddenFailure,
  NotFoundFailure,
  ReverificationRequiredFailure,
  UpstreamFailure,
  ValidationFailure,
} from "@acme/errors";
import { ORPCError, ValidationError } from "@orpc/server";
import type { FastifyReply } from "fastify";
import { z } from "zod";
import { CatalogRefusedError, withCatalogRefusal } from "./catalog-refusal.ts";
import { PublicSettingsUnavailableError } from "./public-settings-store.ts";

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
      message: path === "form" ? "Check the submitted values and try again." : FIELD_ISSUE_MESSAGE,
    };
  });
  return issues.length > 0 ? issues : undefined;
}

type MappedError = {
  status: number;
  orpcCode:
    | "BAD_REQUEST"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "CONFLICT"
    | "SERVICE_UNAVAILABLE"
    | "INTERNAL_SERVER_ERROR";
  payload: PublicErrorPayload | ServiceErrorPayload;
};

function mappedPublic(options: {
  status: number;
  orpcCode: MappedError["orpcCode"];
  code: PublicErrorPayload["code"];
  message: string;
  requestId: string;
}): MappedError {
  return {
    status: options.status,
    orpcCode: options.orpcCode,
    payload: publicErrorPayloadSchema.parse({
      code: options.code,
      message: options.message,
      requestId: options.requestId,
    }),
  };
}

function mappedService(options: {
  status: number;
  orpcCode: MappedError["orpcCode"];
  code: ServiceErrorPayload["code"];
  message: string;
  requestId: string;
}): MappedError {
  return {
    status: options.status,
    orpcCode: options.orpcCode,
    payload: serviceErrorPayloadSchema.parse({
      code: options.code,
      message: options.message,
      requestId: options.requestId,
    }),
  };
}

const domainErrorMap = new Map<
  new (...args: never[]) => Error,
  { status: number; orpcCode: MappedError["orpcCode"]; code: ServiceErrorPayload["code"]; message: string }
>([
  [
    ForbiddenFailure,
    {
      status: 403,
      orpcCode: "FORBIDDEN",
      code: "FORBIDDEN",
      message: FORBIDDEN_ACTION_MESSAGE,
    },
  ],
  [
    ReverificationRequiredFailure,
    {
      status: 403,
      orpcCode: "FORBIDDEN",
      code: "REVERIFICATION_REQUIRED",
      message: "Verify your second factor again to continue.",
    },
  ],
  [
    ValidationFailure,
    { status: 400, orpcCode: "BAD_REQUEST", code: "VALIDATION_ERROR", message: VALIDATION_ERROR_MESSAGE },
  ],
  [NotFoundFailure, { status: 404, orpcCode: "NOT_FOUND", code: "NOT_FOUND", message: RECORD_NOT_FOUND_MESSAGE }],
  [
    StaleWriteFailure,
    {
      status: 409,
      orpcCode: "CONFLICT",
      code: "CONFLICT",
      message: "Settings changed since review. Reload and try again.",
    },
  ],
  [
    ConfigConflictFailure,
    {
      status: 409,
      orpcCode: "CONFLICT",
      code: "CONFLICT",
      message: "This operation key was already used with different input.",
    },
  ],
  [
    WebhookConflictFailure,
    {
      status: 409,
      orpcCode: "CONFLICT",
      code: "CONFLICT",
      message: "This webhook event was already accepted with different content.",
    },
  ],
  [
    UpstreamFailure,
    {
      status: 503,
      orpcCode: "SERVICE_UNAVAILABLE",
      code: "SERVICE_UNAVAILABLE",
      message: "This service is temporarily unavailable. Try again.",
    },
  ],
  [
    PublicSettingsUnavailableError,
    {
      status: 503,
      orpcCode: "SERVICE_UNAVAILABLE",
      code: "SERVICE_UNAVAILABLE",
      message: WORKSPACE_SETTINGS_UNAVAILABLE_MESSAGE,
    },
  ],
]);

function mapDomainError(error: unknown, requestId: string): MappedError | undefined {
  for (const [ErrorType, spec] of domainErrorMap) {
    if (error instanceof ErrorType) {
      if (error instanceof ValidationFailure && error.issues && error.issues.length > 0) {
        return {
          status: spec.status,
          orpcCode: spec.orpcCode,
          payload: publicErrorPayloadSchema.parse({
            code: "VALIDATION_ERROR",
            message: spec.message,
            requestId,
            issues: error.issues,
          }),
        };
      }
      return spec.code === "FORBIDDEN" || spec.code === "VALIDATION_ERROR"
        ? mappedPublic({
            status: spec.status,
            orpcCode: spec.orpcCode,
            code: spec.code,
            message: spec.message,
            requestId,
          })
        : mappedService({
            status: spec.status,
            orpcCode: spec.orpcCode,
            code: spec.code,
            message: spec.message,
            requestId,
          });
    }
  }
  return undefined;
}

const fastifyClientErrorSchema = z.object({
  code: z.string().regex(/^FST_ERR_(?:CTP_|ROUTE_MISSING_CONTENT_TYPE)/u),
  statusCode: z.union([z.literal(400), z.literal(415)]),
});

function mapFastifyClientError(error: unknown, requestId: string): MappedError | undefined {
  if (!fastifyClientErrorSchema.safeParse(error).success) return undefined;
  return mappedPublic({
    status: 400,
    orpcCode: "BAD_REQUEST",
    code: "VALIDATION_ERROR",
    message: VALIDATION_ERROR_MESSAGE,
    requestId,
  });
}

export function mapErrorToPublicPayload(error: unknown, requestId: string): MappedError {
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
  const domain = mapDomainError(error instanceof CatalogRefusedError ? error.generic : error, requestId);
  if (domain) return domain;
  const client = mapFastifyClientError(error, requestId);
  if (client) return client;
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
): ORPCError<string, PublicErrorPayload | ServiceErrorPayload> {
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
  return reply.code(mapped.status).send(withCatalogRefusal(mapped.payload, error, reply.request));
}
