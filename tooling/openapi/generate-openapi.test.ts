import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import { generateOpenApiDocument, writeOpenApiArtifact } from "./generate-openapi.ts";

test("generates internal OpenAPI describing GET /workspace/bootstrap and error responses", async () => {
  const doc = await generateOpenApiDocument();
  expect(doc.info.title).toBe("Internal API");
  const bootstrap = doc.paths?.["/workspace/bootstrap"]?.get;
  expect(bootstrap?.summary).toBe("Load public workspace settings");
  expect(bootstrap?.requestBody).toBeUndefined();
  const responses = bootstrap?.responses ?? {};
  expect(Object.keys(responses).sort()).toEqual(["200", "400", "403", "500"]);
  for (const status of ["400", "403", "500"] as const) {
    const serialized = JSON.stringify(responses[status]);
    expect(serialized).toContain("#/components/schemas/PublicErrorPayload");
    expect(serialized).toContain(`"const":${status}`);
  }
});

test("includes PublicErrorPayload required fields in OpenAPI components", async () => {
  const doc = await generateOpenApiDocument();
  const errorSchema = doc.components?.schemas?.["PublicErrorPayload"];
  expect(errorSchema !== undefined && !("$ref" in errorSchema)).toBe(true);
  if (errorSchema && !("$ref" in errorSchema)) {
    expect(errorSchema.required).toEqual(expect.arrayContaining(["code", "message", "requestId"]));
  }
});

test("writes the OpenAPI artifact as formatted JSON and matches built artifact when present", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lectern-openapi-"));
  try {
    const out = join(dir, "nested", "openapi.json");
    const document = await writeOpenApiArtifact(out);
    const content = readFileSync(out, "utf8");
    expect(content).toBe(`${JSON.stringify(document, null, 2)}\n`);
    const parsed: unknown = JSON.parse(content);
    expect(JSON.stringify(parsed)).toContain("/workspace/bootstrap");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const built = resolve(import.meta.dirname, "../../packages/api-contract/dist/openapi.json");
  if (existsSync(built)) {
    const content = readFileSync(built, "utf8");
    expect(content).toContain("/workspace/bootstrap");
    expect(content).toContain("PublicErrorPayload");
  }
});

test("writes the default artifact when executed as a CLI", () => {
  const result = spawnSync(process.execPath, ["tooling/openapi/generate-openapi.ts"], {
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.error) throw result.error;
  expect(result.status).toBe(0);
  const built = resolve(import.meta.dirname, "../../packages/api-contract/dist/openapi.json");
  const content = readFileSync(built, "utf8");
  expect(content.endsWith("\n")).toBe(true);
  const parsed: unknown = JSON.parse(content);
  expect(JSON.stringify(parsed)).toContain("/workspace/bootstrap");
  const internalBuilt = resolve(import.meta.dirname, "../../packages/api-contract/dist/openapi-internal.json");
  const internalContent = readFileSync(internalBuilt, "utf8");
  expect(internalContent.endsWith("\n")).toBe(true);
  expect(internalContent).toContain("/internal/config/publish");
  expect(internalContent).toContain("ServiceErrorPayload");
});
