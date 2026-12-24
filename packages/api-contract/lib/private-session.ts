import { z } from "zod";

export const privateSessionPath = "/private/session";
export const privateAccessErrors = {
  unauthorized: { code: "UNAUTHORIZED", message: "Authentication required." },
  unavailable: { code: "NOT_FOUND", message: "Page not found." },
} as const;

export const privateAuthorizationErrorSchema = z.strictObject({
  code: z.literal(privateAccessErrors.unauthorized.code),
  message: z.literal(privateAccessErrors.unauthorized.message),
});

export function privateSessionOpenApiPaths(): Record<string, unknown> {
  return {
    [privateSessionPath]: {
      get: {
        summary: "Check the workspace session",
        security: [{ WorkspaceSession: [] }],
        responses: {
          "204": { description: "Active session" },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: z.toJSONSchema(privateAuthorizationErrorSchema, { target: "openapi-3.0" }),
              },
            },
          },
          "403": {
            description: "Origin is not allowed",
            content: { "application/json": { schema: { $ref: "#/components/schemas/PublicErrorPayload" } } },
          },
        },
      },
    },
  };
}
