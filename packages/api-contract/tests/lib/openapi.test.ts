import { expect, test } from "vitest";
import { generateOpenApiDocument } from "../../index.ts";

test("generates OpenAPI metadata and the PublicErrorPayload schema", async () => {
  const doc = await generateOpenApiDocument();
  expect(doc.info.title).toBe("Lectern Internal API");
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
