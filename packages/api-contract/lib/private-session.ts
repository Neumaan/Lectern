import { z } from "zod";

export const privateSessionPath = "/private/session";
export const privateSessionExchangePath = "/private/session/exchange";
export const privateSessionRenewPath = "/private/session/renew";
export const privateSessionRevokePath = "/private/session/revoke";
export const privateSessionRevokeAllPath = "/private/session/revoke-all";
export const privateAccessErrors = {
  unauthorized: { code: "UNAUTHORIZED", message: "Authentication required." },
  unavailable: { code: "NOT_FOUND", message: "Page not found." },
} as const;

export const privateAuthorizationErrorSchema = z.strictObject({
  code: z.literal(privateAccessErrors.unauthorized.code),
  message: z.literal(privateAccessErrors.unauthorized.message),
});

export const privateSessionGrantSchema = z.strictObject({
  token: z.string().min(1),
  maxAgeSeconds: z.number().int().positive(),
});

export const privateSessionRenewGrantSchema = z.strictObject({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
  maxAgeSeconds: z.number().int().positive(),
});

export const privateUnauthorizedResponse = {
  description: "Authentication required",
  content: {
    "application/json": {
      schema: z.toJSONSchema(privateAuthorizationErrorSchema, { target: "openapi-3.0" }),
    },
  },
};

export function privateSessionOpenApiPaths(): Record<string, unknown> {
  return {
    [privateSessionPath]: {
      get: {
        summary: "Check the workspace session",
        security: [{ WorkspaceSession: [] }],
        responses: {
          "204": { description: "Active session" },
          "401": privateUnauthorizedResponse,
          "403": {
            description: "Origin is not allowed",
            content: { "application/json": { schema: { $ref: "#/components/schemas/PublicErrorPayload" } } },
          },
        },
      },
    },
    [privateSessionExchangePath]: {
      post: {
        summary: "Exchange a fresh browser session for a workspace session",
        description:
          "Called by the workspace server only. Requests that carry a browser origin get the generic 404.",
        security: [{ WorkspaceSession: [] }],
        responses: {
          "200": {
            description: "Workspace session for the host cookie",
            content: {
              "application/json": { schema: z.toJSONSchema(privateSessionGrantSchema, { target: "openapi-3.0" }) },
            },
          },
          "401": privateUnauthorizedResponse,
          "404": { description: "Page not found" },
        },
      },
    },
    [privateSessionRenewPath]: {
      post: {
        summary: "Renew a customer workspace session up to the maximum age",
        description:
          "Called by the workspace server only. Requests that carry a browser origin get the generic 404. Staff sessions never renew.",
        security: [{ WorkspaceSession: [] }],
        responses: {
          "200": {
            description: "Renewed workspace session for the host cookie",
            content: {
              "application/json": {
                schema: z.toJSONSchema(privateSessionRenewGrantSchema, { target: "openapi-3.0" }),
              },
            },
          },
          "401": privateUnauthorizedResponse,
          "404": { description: "Page not found" },
        },
      },
    },
    [privateSessionRevokePath]: {
      post: {
        summary: "Revoke the current workspace session",
        description:
          "Called by the workspace server only. Requests that carry a browser origin get the generic 404.",
        security: [{ WorkspaceSession: [] }],
        responses: {
          "204": { description: "Session revoked" },
          "401": privateUnauthorizedResponse,
          "404": { description: "Page not found" },
        },
      },
    },
    [privateSessionRevokeAllPath]: {
      post: {
        summary: "Revoke every active workspace session of the current user",
        description:
          "Called by the workspace server only. Requests that carry a browser origin get the generic 404.",
        security: [{ WorkspaceSession: [] }],
        responses: {
          "204": { description: "All sessions revoked" },
          "401": privateUnauthorizedResponse,
          "404": { description: "Page not found" },
        },
      },
    },
  };
}
