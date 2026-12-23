import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateInternalOpenApiDocument, generateOpenApiDocument } from "@acme/api-contract";

export { generateInternalOpenApiDocument, generateOpenApiDocument };

export async function writeOpenApiArtifact(
  outputPath: string,
  generate: () => Promise<unknown> = generateOpenApiDocument,
) {
  const document = await generate();
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  return document;
}

if (import.meta.main) {
  const root = dirname(fileURLToPath(import.meta.url));
  await writeOpenApiArtifact(
    resolve(root, "../../packages/api-contract/dist/openapi.json"),
    generateOpenApiDocument,
  );
  await writeOpenApiArtifact(
    resolve(root, "../../packages/api-contract/dist/openapi-internal.json"),
    generateInternalOpenApiDocument,
  );
}
