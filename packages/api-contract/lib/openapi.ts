import {
  CONFIG_BILLING_ACCEPT,
  isBillingProfileField,
  isOnboardingProfileField,
  LABELS_MEDIA_TYPE,
  MARKETING_MEDIA_TYPE,
  ONBOARDING_MEDIA_TYPE,
  originalUiLabels,
  isOriginalUiLabel,
  CONFIG_PUBLISH_PATH,
  CONFIG_REPAIR_PATH,
  CONFIG_ROLLBACK_PATH,
} from "@acme/config";
import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { z } from "zod";
import { privateAccountContract } from "./account-preferences.ts";
import { configErrorPayloadSchema, operatorConfigContract } from "./config-contract.ts";
import { publicErrorPayloadSchema, serviceErrorPayloadSchema } from "./errors.ts";
import { addPrivateBillingProfile } from "./openapi-billing-profile.ts";
import { privateRpcPrefix } from "./private-rpc-paths.ts";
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

export async function generateOpenApiDocument() {
  const doc = await createGenerator().generate(contract, {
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
  addLabelProfile(doc.paths?.["/workspace/content"]?.get?.responses?.["200"]);
  return doc;
}

const pendingDeliveryPaths = new Set<string>([CONFIG_PUBLISH_PATH, CONFIG_ROLLBACK_PATH, CONFIG_REPAIR_PATH]);
const catalogCheckPaths = new Set<string>([CONFIG_PUBLISH_PATH, CONFIG_ROLLBACK_PATH]);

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

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Limit the negotiated change to label maps. Keep every envelope and known field constraint intact. */
function describeLabels(value: unknown, extended: boolean): boolean {
  if (!isObject(value) && !Array.isArray(value)) return false;
  let found = false;
  for (const [key, child] of Object.entries(value)) {
    if (key !== "uiLabels" || !isObject(child) || !isObject(child["properties"])) {
      found = describeLabels(child, extended) || found;
      continue;
    }
    found = true;
    if (extended) {
      child["additionalProperties"] = true;
      continue;
    }
    child["properties"] = originalUiLabels(child["properties"]);
    const required = child["required"];
    if (required !== undefined) child["required"] = z.array(z.string()).parse(required).filter(isOriginalUiLabel);
  }
  return found;
}

function stripFields(value: unknown, omit: (field: string) => boolean): boolean {
  if (Array.isArray(value)) return value.map((child) => stripFields(child, omit)).includes(true);
  if (!isObject(value)) return false;
  const properties = value["properties"];
  const removed = isObject(properties) ? Object.keys(properties).filter(omit) : [];
  if (isObject(properties))
    value["properties"] = Object.fromEntries(Object.entries(properties).filter(([key]) => !omit(key)));
  if (Array.isArray(value["required"]))
    value["required"] = z
      .array(z.string())
      .parse(value["required"])
      .filter((key) => !omit(key));
  const changed = Object.values(value).map((child) => stripFields(child, omit));
  return changed.includes(true) || removed.length > 0;
}

const isMarketingField = (field: string) => field === "marketing";
function addLabelProfile(response: unknown) {
  const content = asRecord(response)?.["content"];
  if (!isObject(content)) return;
  const json = content["application/json"];
  const onboarding = structuredClone(json);
  const hasLabels = describeLabels(onboarding, true);
  const hasOnboarding = stripFields(json, isOnboardingProfileField);
  const marketing = structuredClone(json);
  const hasMarketing = stripFields(json, isMarketingField);
  if (!hasLabels && !hasMarketing && !hasOnboarding) return;
  if (hasOnboarding) content[ONBOARDING_MEDIA_TYPE] = onboarding;
  content[CONFIG_BILLING_ACCEPT] = structuredClone(marketing);
  stripFields(marketing, isBillingProfileField);
  stripFields(json, isBillingProfileField);
  if (hasLabels) {
    const labels = structuredClone(json);
    describeLabels(labels, true);
    stripFields(labels, isMarketingField);
    content[LABELS_MEDIA_TYPE] = labels;
  }
  describeLabels(json, false);
  if (hasMarketing) content[MARKETING_MEDIA_TYPE] = marketing;
}

function alignWorkspaceOperation(operation: Record<string, unknown>) {
  const responses = asRecord(operation["responses"]);
  if (!responses) return operation;
  const success = wrapRpcBody(asRecord(responses["200"]));
  addLabelProfile(success);
  return {
    ...operation,
    responses: {
      "200": success,
      "400": { description: "Bad request", content: rpcErrorContent },
      "403": { description: "Forbidden", content: rpcErrorContent },
      "500": { description: "Internal error", content: rpcErrorContent },
      "503": { description: "Public settings unavailable", content: rpcErrorContent },
    },
  };
}

function alignPrivateRpcOperation(path: string, operation: Record<string, unknown>) {
  const requestBody = asRecord(operation["requestBody"]);
  const responses = asRecord(operation["responses"]);
  const success = wrapRpcBody(asRecord(responses?.["200"]));
  addPrivateBillingProfile(path, success);
  return {
    ...operation,
    security: [{ WorkspaceSession: [] }],
    requestBody: wrapRpcBody(requestBody, requestBody?.["required"] === true),
    responses: {
      "200": success,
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
  addLabelProfile(responses["200"]);
  const flatError = jsonContent({ $ref: "#/components/schemas/ServiceErrorPayload" });
  const checkError = catalogCheckPaths.has(path)
    ? { ...flatError, [CONFIG_BILLING_ACCEPT]: { schema: { $ref: "#/components/schemas/ConfigErrorPayload" } } }
    : flatError;
  const nextResponses: Record<string, unknown> = {
    "200": responses["200"],
    "400": { description: "Validation error", content: checkError },
    "403": { description: "Forbidden", content: flatError },
    "404": { description: "Not found", content: flatError },
    "409": { description: "Conflict or stale write", content: flatError },
    "429": rateLimitedResponse,
    "500": { description: "Internal error", content: flatError },
    "503": { description: "Service unavailable", content: checkError },
  };
  if (pendingDeliveryPaths.has(path) && responses["200"] !== undefined) {
    nextResponses["202"] = {
      ...(asRecord(responses["200"]) ?? {}),
      description: "Committed; public copy delivery pending",
    };
  }
  return { ...operation, responses: nextResponses };
}

function alignPathItem(rawPath: string, item: Record<string, unknown>): Record<string, unknown> {
  const align = rawPath.startsWith(`${privateRpcPrefix}/`)
    ? (op: Record<string, unknown>) => alignPrivateRpcOperation(rawPath, op)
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
      info: { title: "Internal API (Workspace and Operator Config)", version: "0.0.0" },
      commonSchemas: {
        PublicErrorPayload: { schema: publicErrorPayloadSchema },
        ServiceErrorPayload: { schema: serviceErrorPayloadSchema },
        ConfigErrorPayload: { schema: configErrorPayloadSchema },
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
