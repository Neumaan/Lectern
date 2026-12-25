import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { openApiBaselinePath } from "../ci/change-selection.ts";
import { compareOpenApiBaseline } from "./baseline.ts";
import { generateInternalOpenApiDocument } from "./generate-openapi.ts";

const ok = { description: "OK" };
const baseline = {
  openapi: "3.1.1",
  info: { title: "Internal API", version: "0.0.0" },
  paths: {
    "/rpc/workspace/bootstrap": { post: { responses: { 200: ok } } },
    "/internal/config/publish": { post: { responses: { 202: ok } }, get: { responses: { 200: ok } } },
  },
  components: { schemas: { PublicErrorPayload: { type: "object", required: ["code"] } } },
};

test("a generated contract identical to the reviewed baseline passes", () => {
  expect(compareOpenApiBaseline(baseline, structuredClone(baseline))).toEqual({
    matched: true,
    report: "Generated OpenAPI matches the reviewed baseline.",
  });
});

test("every removed, added or changed operation and component is listed for review", () => {
  const generated = {
    ...baseline,
    info: { ...baseline.info, version: "0.0.1" },
    paths: {
      "/rpc/workspace/bootstrap": { post: { responses: { 200: ok, 503: ok } } },
      "/internal/config/publish": { post: baseline.paths["/internal/config/publish"].post },
      "/private/session": { get: { responses: { 401: ok } } },
    },
    components: {
      schemas: { PublicErrorPayload: { type: "object", required: ["code", "requestId"] } },
      securitySchemes: { session: { type: "http", scheme: "bearer" } },
    },
  };
  expect(compareOpenApiBaseline(baseline, generated)).toEqual({
    matched: false,
    report: [
      "Generated OpenAPI differs from the reviewed baseline. Review the changes and update the baseline.",
      "- changed info",
      "- removed GET /internal/config/publish",
      "- changed POST /rpc/workspace/bootstrap",
      "- added GET /private/session",
      "- changed components.schemas.PublicErrorPayload",
      "- added components.securitySchemes.session",
    ].join("\n"),
  });
});

test("the checked-in baseline matches the contract generated from source", async () => {
  const reviewed: unknown = JSON.parse(
    readFileSync(new URL(`../../${openApiBaselinePath}`, import.meta.url), "utf8"),
  );
  expect(compareOpenApiBaseline(reviewed, await generateInternalOpenApiDocument()).report).toBe(
    "Generated OpenAPI matches the reviewed baseline.",
  );
});
