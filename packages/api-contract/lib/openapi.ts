import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { z } from "zod";
import { operatorConfigContract } from "./config-contract.ts";
import { publicErrorPayloadSchema, serviceErrorPayloadSchema } from "./errors.ts";
import { privateSessionOpenApiPaths } from "./private-session.ts";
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

const pendingDeliveryPaths = new Set([
  "/internal/config/publish",
  "/internal/config/rollback",
  "/internal/config/repair-delivery",
]);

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

const recordSchema = z.record(z.string(), z.unknown());

function asRecord(value: unknown): Record<string, unknown> | undefined {
  const parsed = recordSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function alignWorkspaceOperation(operation: Record<string, unknown>) {
  const responses = asRecord(operation["responses"]);
  if (!responses) return operation;
  const ok = asRecord(responses["200"]);
  const okSchema = asRecord(asRecord(asRecord(ok?.["content"])?.["application/json"])?.["schema"]);
  const wrappedOk = okSchema
    ? {
        description: ok?.["description"] ?? "OK",
        content: jsonContent({
          type: "object",
          required: ["json"],
          properties: { json: okSchema },
          additionalProperties: false,
        }),
      }
    : ok;
  const errorBody = jsonContent({
    oneOf: [
      rpcErrorEnvelopeRef,
      { $ref: "#/components/schemas/ServiceErrorPayload" },
      { $ref: "#/components/schemas/PublicErrorPayload" },
    ],
  });
  return {
    ...operation,
    responses: {
      "200": wrappedOk,
      "400": { description: "Bad request", content: errorBody },
      "403": { description: "Forbidden", content: errorBody },
      "500": { description: "Internal error", content: errorBody },
      "503": { description: "Public settings unavailable", content: errorBody },
    },
  };
}

function alignOperatorOperation(path: string, operation: Record<string, unknown>) {
  const responses = asRecord(operation["responses"]);
  if (!responses) return operation;
  const flatError = jsonContent({ $ref: "#/components/schemas/ServiceErrorPayload" });
  const nextResponses: Record<string, unknown> = {
    "200": responses["200"],
    "400": { description: "Validation error", content: flatError },
    "403": { description: "Forbidden", content: flatError },
    "404": { description: "Not found", content: flatError },
    "409": { description: "Conflict or stale write", content: flatError },
    "500": { description: "Internal error", content: flatError },
    "503": { description: "Service unavailable", content: flatError },
  };
  if (pendingDeliveryPaths.has(path) && responses["200"] !== undefined) {
    nextResponses["202"] = {
      ...(asRecord(responses["200"]) ?? {}),
      description: "Committed; public copy delivery pending",
    };
  }
  return { ...operation, responses: nextResponses };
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
    const nextItem: Record<string, unknown> = {};
    for (const [method, rawOp] of Object.entries(item)) {
      const op = asRecord(rawOp);
      nextItem[method] = op ? alignOperatorOperation(rawPath, op) : rawOp;
    }
    aligned[rawPath] = nextItem;
  }
  return aligned;
}

export async function generateInternalOpenApiDocument() {
  const doc = await createGenerator().generate(
    { ...contract, ...operatorConfigContract },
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
