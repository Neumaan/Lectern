import { z } from "zod";

export const privateSessionPath = "/private/session";
export const privateSessionExchangePath = "/private/session/exchange";
export const privateSessionRenewPath = "/private/session/renew";
export const privateSessionReverifyPath = "/private/session/reverify";
export const privateSessionRevokePath = "/private/session/revoke";
export const privateSessionRevokeAllPath = "/private/session/revoke-all";
export const staffConsoleAccessPath = "/internal/staff/access";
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
export const privateSessionReverifyInputSchema = z.strictObject({
  token: z.string().min(1).max(4_096),
});

export const privateSessionRenewGrantSchema = z.strictObject({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
  maxAgeSeconds: z.number().int().positive(),
});

export const privateSessionRenewFailureHeader = "x-session-renew-failure";
export const privateSessionRenewFailureSchema = z.enum(["max_age_reached", "staff_non_renewable"]);
export type PrivateSessionRenewFailure = z.infer<typeof privateSessionRenewFailureSchema>;

/** The visitor's address, forwarded by the workspace server. The API trusts it only beside the shared secret. */
export const workspaceClientAddressHeader = "x-workspace-client-address";
export const workspaceProxySecretHeader = "x-workspace-proxy-secret";

export const readinessResponseSchema = z.object({ status: z.literal("ready") });
export const readinessUnavailableResponseSchema = z.object({ status: z.literal("unavailable") });

export const privateUnauthorizedResponse = {
  description: "Authentication required",
  content: {
    "application/json": {
      schema: z.toJSONSchema(privateAuthorizationErrorSchema, { target: "openapi-3.0" }),
    },
  },
};

const internalPostDescription =
  "Called by the workspace server only. Requests that carry a browser origin are refused.";

const publicErrorContent = {
  "application/json": { schema: { $ref: "#/components/schemas/PublicErrorPayload" } },
};
export const rateLimitedResponse = {
  description: "Too many requests",
  headers: { "Retry-After": { schema: { type: "integer", minimum: 1 } } },
  content: publicErrorContent,
};

function jsonSuccess(description: string, schema: z.ZodType) {
  return {
    description,
    content: { "application/json": { schema: z.toJSONSchema(schema, { target: "openapi-3.0" }) } },
  };
}

/** The identity provider did not answer, so the session is neither confirmed nor refused. */
const sessionUnavailableResponse = {
  description: "Sessions cannot be checked right now",
  content: { "application/json": { schema: { $ref: "#/components/schemas/ServiceErrorPayload" } } },
};

function internalPostOperation(
  summary: string,
  responses: Record<string, unknown>,
  { description = internalPostDescription, requestBody }: { description?: string; requestBody?: unknown } = {},
) {
  return {
    post: {
      summary,
      description,
      security: [{ WorkspaceSession: [] }],
      ...(requestBody === undefined ? {} : { requestBody }),
      responses: {
        "401": privateUnauthorizedResponse,
        "404": { description: "Page not found" },
        "503": sessionUnavailableResponse,
        ...responses,
      },
    },
  };
}

function sessionCheckOperation() {
  return {
    get: {
      summary: "Check the workspace session",
      security: [{ WorkspaceSession: [] }],
      responses: {
        "204": { description: "Active session" },
        "401": privateUnauthorizedResponse,
        "403": {
          description: "Origin is not allowed",
          content: publicErrorContent,
        },
        "503": sessionUnavailableResponse,
      },
    },
  };
}

function staffConsoleAccessOperation() {
  return {
    get: {
      summary: "Check access to the staff console",
      description:
        "Called by the workspace server for a session with a staff permission. Each action checks the second factor.",
      security: [{ WorkspaceSession: [] }],
      responses: {
        "204": { description: "Staff console access allowed" },
        "403": { description: "Origin is not allowed", content: publicErrorContent },
        "404": { description: "Page not found" },
        "429": rateLimitedResponse,
        "503": sessionUnavailableResponse,
      },
    },
  };
}

const renewUnauthorizedResponse = {
  ...privateUnauthorizedResponse,
  headers: {
    [privateSessionRenewFailureHeader]: {
      description: "Reason a verified workspace session cannot renew",
      schema: z.toJSONSchema(privateSessionRenewFailureSchema, { target: "openapi-3.0" }),
    },
  },
};

function reverifyOperation() {
  return internalPostOperation(
    "Update a staff session with fresh second-factor evidence",
    {
      "200": jsonSuccess("Workspace session for the host cookie", privateSessionGrantSchema),
      "400": { description: "Request body is not valid JSON", content: publicErrorContent },
      "429": rateLimitedResponse,
    },
    {
      description: `${internalPostDescription} The staff workspace session keeps its original expiry.`,
      requestBody: {
        ...jsonSuccess("Fresh browser session token", privateSessionReverifyInputSchema),
        required: true,
      },
    },
  );
}

export function privateSessionOpenApiPaths(): Record<string, unknown> {
  return {
    [staffConsoleAccessPath]: staffConsoleAccessOperation(),
    [privateSessionPath]: sessionCheckOperation(),
    [privateSessionExchangePath]: internalPostOperation(
      "Exchange a fresh browser session for a workspace session",
      {
        "200": jsonSuccess("Workspace session for the host cookie", privateSessionGrantSchema),
        "429": rateLimitedResponse,
      },
    ),
    [privateSessionRenewPath]: internalPostOperation(
      "Renew a customer workspace session up to the maximum age",
      {
        "200": jsonSuccess("Renewed workspace session for the host cookie", privateSessionRenewGrantSchema),
        "401": renewUnauthorizedResponse,
        "429": rateLimitedResponse,
      },
      { description: `${internalPostDescription} Staff sessions never renew.` },
    ),
    [privateSessionReverifyPath]: reverifyOperation(),
    [privateSessionRevokePath]: internalPostOperation("Revoke the current workspace session", {
      "204": { description: "Session revoked" },
    }),
    [privateSessionRevokeAllPath]: internalPostOperation(
      "Revoke every active workspace session of the current user",
      { "204": { description: "All sessions revoked" } },
    ),
  };
}
