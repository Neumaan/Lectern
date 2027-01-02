import { expect, test } from "vitest";
import { z } from "zod";
import { generateInternalOpenApiDocument, generateOpenApiDocument } from "../../index.ts";

const pathResponsesSchema = z.object({ responses: z.record(z.string(), z.unknown()) });

function responseCodes(pathItem: unknown, method: "get" | "post"): string[] {
  const parsed = z.object({ [method]: pathResponsesSchema }).safeParse(pathItem);
  return parsed.success ? Object.keys(parsed.data[method]?.responses ?? {}).sort() : [];
}

test("generates OpenAPI metadata and the PublicErrorPayload schema", async () => {
  const doc = await generateOpenApiDocument();
  expect(doc.info.title).toBe("Internal API");
  expect(doc.info.version).toBe("0.0.0");
  expect(Object.keys(doc.components?.schemas ?? {})).toEqual(["PublicErrorPayload"]);
  expect(JSON.stringify(doc.components?.schemas?.["PublicErrorPayload"])).toContain(
    '"enum":["VALIDATION_ERROR","FORBIDDEN","INTERNAL_ERROR"]',
  );
});

test("describes the workspace bootstrap GET route and error responses", async () => {
  const doc = await generateOpenApiDocument();
  const route = doc.paths?.["/workspace/bootstrap"]?.get;
  expect(route?.summary).toBe("Load public workspace settings");
  expect(route?.description).toBe("Returns the configured app display name and available Artifact types.");
  expect(Object.keys(route?.responses ?? {}).sort()).toEqual(["200", "400", "403", "500"]);
});

test("generates combined internal OpenAPI with the operator config routes and their error payloads", async () => {
  const doc = await generateInternalOpenApiDocument();
  expect(Object.keys(doc.components?.schemas ?? {}).sort()).toEqual([
    "ConfigErrorPayload",
    "PublicErrorPayload",
    "ServiceErrorPayload",
  ]);
  expect(Object.keys(doc.paths ?? {})).toEqual(
    expect.arrayContaining([
      "/rpc/workspace/bootstrap",
      "/private/session",
      "/internal/config/history",
      "/internal/config/review",
      "/internal/config/publish",
      "/internal/config/rollback",
      "/internal/config/repair-delivery",
    ]),
  );
  expect(doc.components?.securitySchemes?.["WorkspaceSession"]).toEqual({ type: "http", scheme: "bearer" });
  expect(responseCodes(doc.paths?.["/rpc/workspace/bootstrap"], "get")).toEqual([
    "200",
    "400",
    "403",
    "500",
    "503",
  ]);
  expect(JSON.stringify(doc.paths?.["/internal/config/publish"])).toContain("ConfigErrorPayload");
  expect(JSON.stringify(doc.paths?.["/internal/config/repair-delivery"])).not.toContain("ConfigErrorPayload");
  expect(responseCodes(doc.paths?.["/internal/config/publish"], "post")).toEqual([
    "200",
    "202",
    "400",
    "403",
    "404",
    "409",
    "429",
    "500",
    "503",
  ]);
});

test("describes the private session management routes and their status codes", async () => {
  const doc = await generateInternalOpenApiDocument();
  expect(responseCodes(doc.paths?.["/private/session"], "get")).toEqual(["204", "401", "403", "503"]);
  expect(responseCodes(doc.paths?.["/private/session/renew"], "post")).toEqual([
    "200",
    "401",
    "404",
    "429",
    "503",
  ]);
  expect(responseCodes(doc.paths?.["/private/session/reverify"], "post")).toEqual([
    "200",
    "400",
    "401",
    "404",
    "429",
    "503",
  ]);
  expect(responseCodes(doc.paths?.["/private/session/revoke"], "post")).toEqual(["204", "401", "404", "503"]);
  expect(responseCodes(doc.paths?.["/private/session/revoke-all"], "post")).toEqual(["204", "401", "404", "503"]);
  expect(responseCodes(doc.paths?.["/internal/staff/access"], "get")).toEqual(["204", "403", "404", "429", "503"]);
});

test("describes the private preferences RPC envelope and session requirement", async () => {
  const doc = await generateInternalOpenApiDocument();
  const postSchema = z.object({
    security: z.array(z.record(z.string(), z.array(z.string()))),
    requestBody: z.unknown().optional(),
  });
  for (const procedure of ["get", "update"]) {
    const path = doc.paths?.[`/private/rpc/account/preferences/${procedure}`];
    const post = z.object({ post: postSchema }).parse(path).post;
    expect(post.security).toEqual([{ WorkspaceSession: [] }]);
    expect(responseCodes(path, "post")).toEqual(["200", "400", "401", "403", "429", "500"]);
  }
  const update = z.object({ post: postSchema }).parse(doc.paths?.["/private/rpc/account/preferences/update"]).post;
  expect(update.requestBody).toMatchObject({
    content: { "application/json": { schema: { properties: { json: { additionalProperties: false } } } } },
  });
});

const labelsMedia = "application/json; profile=labels";
const knownLabel = { properties: { close: { type: "string" } } };
const fixed = { ...knownLabel, additionalProperties: false };
const extensible = { ...knownLabel, additionalProperties: true };

function contentSchema(uiLabels: typeof fixed) {
  return { additionalProperties: false, properties: { uiLabels, copy: { additionalProperties: false } } };
}

test("both workspace documents retain the strict JSON contract and offer extensible labels", async () => {
  const doc = await generateOpenApiDocument();
  expect(doc.paths?.["/workspace/content"]?.get?.responses?.["200"]).toMatchObject({
    content: {
      "application/json": { schema: contentSchema(fixed) },
      [labelsMedia]: { schema: contentSchema(extensible) },
    },
  });
  const { paths } = await generateInternalOpenApiDocument();
  const rpc = (labels: typeof fixed) => ({
    schema: { additionalProperties: false, properties: { json: contentSchema(labels) } },
  });
  expect(paths["/rpc/workspace/content"]).toMatchObject({
    get: { responses: { "200": { content: { "application/json": rpc(fixed), [labelsMedia]: rpc(extensible) } } } },
  });
});

test("publish keeps the request strict and offers both label formats on delivered and pending responses", async () => {
  const { paths } = await generateInternalOpenApiDocument();
  const settings = (uiLabels: typeof fixed) => ({ additionalProperties: false, properties: { uiLabels } });
  const outcome = (labels: typeof fixed) => ({
    schema: { properties: { envelope: { properties: { settings: settings(labels) } } } },
  });
  const content = { "application/json": outcome(fixed), [labelsMedia]: outcome(extensible) };
  expect(paths["/internal/config/publish"]).toMatchObject({
    post: {
      requestBody: {
        content: {
          "application/json": {
            schema: { additionalProperties: false, properties: { settings: settings(fixed) } },
          },
        },
      },
      responses: {
        "200": { content },
        "202": { content, description: "Committed; public copy delivery pending" },
        "400": { description: "Validation error" },
      },
    },
  });
  expect(responseCodes(paths["/internal/config/review"], "post")).not.toContain("202");
  expect(paths["/private/session/exchange"]).toMatchObject({
    post: {
      responses: { "200": { content: { "application/json": { schema: { additionalProperties: false } } } } },
    },
  });
});

test("documents billing fields solely for the billing workspace profile", async () => {
  const { paths } = await generateInternalOpenApiDocument();
  const response = ["get", "responses", "200", "content"];
  const copy = ["schema", "properties", "json", "properties", "copy", "properties", "billingHeading"];
  const content = paths["/rpc/workspace/content"];
  expect(content).not.toHaveProperty([...response, "application/json", ...copy]);
  expect(content).not.toHaveProperty([...response, labelsMedia, ...copy]);
  expect(content).not.toHaveProperty([...response, "application/json; profile=marketing", ...copy]);
  expect(content).toHaveProperty([...response, "application/json; profile=billing", ...copy], {
    type: "string",
    minLength: 1,
    maxLength: 80,
    pattern: "^[^<>]+$",
  });
});
