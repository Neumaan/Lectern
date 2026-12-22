import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { publicErrorPayloadSchema } from "./errors.ts";
import { contract } from "./workspace.ts";

// Source: https://orpc.dev/docs/openapi/openapi-specification
export async function generateOpenApiDocument() {
  const generator = new OpenAPIGenerator({
    schemaConverters: [new ZodToJsonSchemaConverter()],
  });
  return generator.generate(contract, {
    info: {
      title: "Lectern Internal API",
      version: "0.0.0",
    },
    commonSchemas: {
      PublicErrorPayload: {
        schema: publicErrorPayloadSchema,
      },
    },
  });
}
