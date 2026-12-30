import { CONFIG_PUBLISH_PATH, CONFIG_REPAIR_PATH, CONFIG_ROLLBACK_PATH } from "@acme/config";
import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { z } from "zod";
import { privateAccountContract, privateRpcPrefix } from "./account-preferences.ts";
import { operatorConfigContract } from "./config-contract.ts";
import { publicErrorPayloadSchema, serviceErrorPayloadSchema } from "./errors.ts";
import {
  privateSessionOpenApiPaths,
  privateUnauthorizedResponse,
  rateLimitedResponse,
} from "./private-session.ts";
import { contract } from "./workspace.ts";

function createGenerator() {
  return new OpenAPIGenerator({
    schemaConverters: [new ZodToJsonSchemaConverter()],
  });
}

// Source: https://orpc.dev/docs/openapi/openapi-specification
export async function generateOpenApiDocument() {
  return createGenerator().generate(contract, {
    info: {
      title: "Internal API",
      version: "0.0.0",
    },
    commonSchemas: {
      PublicErrorPayload: {
        schema: publicErrorPayloadSchema,
      },
    },
  });
}

const pendingDeliveryPaths = new Set<string>([CONFIG_PUBLISH_PATH, CONFIG_ROLLBACK_PATH, CONFIG_REPAIR_PATH]);

const rpcErrorEnvelopeRef = {
  type: "object",
  required: ["json"],
  properties: {
    json: {
      type: "object",
      required: ["defined", "code", "status", "message", "data"],
      properties: {
        defined: { type: "boolean" },
        code: { type: "string" },
        status: { type: "integer" },
        message: { type: "string" },
        data: { $ref: "#/components/schemas/ServiceErrorPayload" },
      },
    },
  },
} as const;

function jsonContent(schema: unknown) {
  return { "application/json": { schema } };
}

function rpcEnvelope(schema: unknown, required = true) {
  return {
    type: "object",
    ...(required ? { required: ["json"] } : {}),
    properties: { json: schema },
    additionalProperties: false,
  };
}

const rpcErrorContent = jsonContent({
  oneOf: [
    rpcErrorEnvelopeRef,
    { $ref: "#/components/schemas/ServiceErrorPayload" },
    { $ref: "#/components/schemas/PublicErrorPayload" },
  ],
});

const recordSchema = z.record(z.string(), z.unknown());

function asRecord(value: unknown): Record<string, unknown> | undefined {
  const parsed = recordSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function wrapRpcBody(body: Record<string, unknown> | undefined, required = true) {
  const schema = asRecord(asRecord(asRecord(body?.["content"])?.["application/json"])?.["schema"]);
  return schema
    ? {
        ...body,
        content: jsonContent(rpcEnvelope(schema, required)),
      }
    : body;
}

/**
 * Opens a settings response to new fields, because its readers ignore the ones they do not know. Requests stay
 * closed, and so do the other responses, whose readers are strict.
 */
function allowNewFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(allowNewFields);
  const record = asRecord(value);
  if (record === undefined) return value;
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key, entry]) => key !== "additionalProperties" || entry !== false)
      .map(([key, entry]) => [key, allowNewFields(entry)]),
  );
}

function alignWorkspaceOperation(operation: Record<string, unknown>) {
  const responses = asRecord(operation["responses"]);
  if (!responses) return operation;
  return {
    ...operation,
    responses: {
      "200": allowNewFields(wrapRpcBody(asRecord(responses["200"]))),
      "400": { description: "Bad request", content: rpcErrorContent },
      "403": { description: "Forbidden", content: rpcErrorContent },
      "500": { description: "Internal error", content: rpcErrorContent },
      "503": { description: "Public settings unavailable", content: rpcErrorContent },
    },
  };
}

function alignPrivateRpcOperation(operation: Record<string, unknown>) {
  const requestBody = asRecord(operation["requestBody"]);
  const responses = asRecord(operation["responses"]);
  return {
    ...operation,
    security: [{ WorkspaceSession: [] }],
    requestBody: wrapRpcBody(requestBody, requestBody?.["required"] === true),
    responses: {
      "200": wrapRpcBody(asRecord(responses?.["200"])),
      "400": { description: "Bad request", content: rpcErrorContent },
      "401": privateUnauthorizedResponse,
      "403": {
        description: "Browser origin is not allowed",
        content: jsonContent({ $ref: "#/components/schemas/PublicErrorPayload" }),
      },
      "429": rateLimitedResponse,
      "500": { description: "Internal error", content: rpcErrorContent },
    },
  };
}

function alignOperatorOperation(path: string, operation: Record<string, unknown>) {
  const responses = asRecord(operation["responses"]);
  if (!responses) return operation;
  const flatError = jsonContent({ $ref: "#/components/schemas/ServiceErrorPayload" });
  const success = allowNewFields(responses["200"]);
  const nextResponses: Record<string, unknown> = {
    "200": success,
    "400": { description: "Validation error", content: flatError },
    "403": { description: "Forbidden", content: flatError },
    "404": { description: "Not found", content: flatError },
    "409": { description: "Conflict or stale write", content: flatError },
    "429": rateLimitedResponse,
    "500": { description: "Internal error", content: flatError },
    "503": { description: "Service unavailable", content: flatError },
  };
  if (pendingDeliveryPaths.has(path) && success !== undefined) {
    nextResponses["202"] = {
      ...(asRecord(success) ?? {}),
      description: "Committed; public copy delivery pending",
    };
  }
  return { ...operation, responses: nextResponses };
}

function alignPathItem(rawPath: string, item: Record<string, unknown>): Record<string, unknown> {
  const align = rawPath.startsWith(`${privateRpcPrefix}/`)
    ? alignPrivateRpcOperation
    : (op: Record<string, unknown>) => alignOperatorOperation(rawPath, op);
  const nextItem: Record<string, unknown> = {};
  for (const [method, rawOp] of Object.entries(item)) {
    const op = asRecord(rawOp);
    nextItem[method] = op === undefined ? rawOp : align(op);
  }
  return nextItem;
}

function alignRuntimePaths(paths: Record<string, unknown>): Record<string, unknown> {
  const aligned: Record<string, unknown> = {};
  for (const [rawPath, rawItem] of Object.entries(paths)) {
    const item = asRecord(rawItem);
    if (!item) continue;
    if (rawPath.startsWith("/workspace/")) {
      const getOp = asRecord(item["get"]);
      aligned[`/rpc${rawPath}`] = getOp ? { ...item, get: alignWorkspaceOperation(getOp) } : item;
      continue;
    }
    aligned[rawPath] = alignPathItem(rawPath, item);
  }
  return aligned;
}

export async function generateInternalOpenApiDocument() {
  const doc = await createGenerator().generate(
    { ...contract, ...operatorConfigContract, ...privateAccountContract },
    {
      info: {
        title: "Internal API (Workspace and Operator Config)",
        version: "0.0.0",
      },
      commonSchemas: {
        PublicErrorPayload: {
          schema: publicErrorPayloadSchema,
        },
        ServiceErrorPayload: {
          schema: serviceErrorPayloadSchema,
        },
      },
    },
  );
  return {
    ...doc,
    components: {
      ...doc.components,
      securitySchemes: {
        ...doc.components?.securitySchemes,
        WorkspaceSession: { type: "http", scheme: "bearer" },
      },
    },
    paths: {
      ...alignRuntimePaths(doc.paths ?? {}),
      ...privateSessionOpenApiPaths(),
    },
  };
}
