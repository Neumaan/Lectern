import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateOpenApiDocument } from "@acme/api-contract";

export { generateOpenApiDocument };

export async function writeOpenApiArtifact(outputPath: string) {
  const document = await generateOpenApiDocument();
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  return document;
}

if (import.meta.main) {
  const defaultOut = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../packages/api-contract/dist/openapi.json",
  );
  await writeOpenApiArtifact(defaultOut);
}
