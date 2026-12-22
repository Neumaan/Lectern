import { z } from "zod";

export const WORKSPACE_SETTINGS_ERROR_MESSAGE = "We couldn’t load your workspace settings. Try again.";
export const WORKSPACE_SETTINGS_FALLBACK_MESSAGE = "We couldn’t reach the workspace service. Try again.";
export const VALIDATION_ERROR_MESSAGE = "Check the highlighted fields and try again.";
export const INTERNAL_ERROR_MESSAGE = "Something went wrong. Try again.";
export const FORBIDDEN_ORIGIN_MESSAGE = "Origin is not allowed.";

export const publicErrorCodeSchema = z.enum(["VALIDATION_ERROR", "FORBIDDEN", "INTERNAL_ERROR"]);

export const publicFieldIssueSchema = z
  .object({
    path: z.string().min(1),
    message: z.string().min(1),
  })
  .strict();

export const publicErrorPayloadSchema = z
  .object({
    code: publicErrorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    issues: z.array(publicFieldIssueSchema).optional(),
  })
  .strict();

export type PublicErrorCode = z.infer<typeof publicErrorCodeSchema>;
export type PublicFieldIssue = z.infer<typeof publicFieldIssueSchema>;
export type PublicErrorPayload = z.infer<typeof publicErrorPayloadSchema>;

export const contractErrors = {
  BAD_REQUEST: {
    status: 400,
    message: VALIDATION_ERROR_MESSAGE,
    data: publicErrorPayloadSchema,
  },
  FORBIDDEN: {
    status: 403,
    message: FORBIDDEN_ORIGIN_MESSAGE,
    data: publicErrorPayloadSchema,
  },
  INTERNAL_SERVER_ERROR: {
    status: 500,
    message: INTERNAL_ERROR_MESSAGE,
    data: publicErrorPayloadSchema,
  },
} as const;

export type SafeUiError = {
  message: string;
  requestId?: string;
};

function readObjectProperty(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  return Reflect.get(value, key);
}

// Extract only validated public error fields; ignore untrusted server text.
export function resolveWorkspaceSettingsError(error: unknown): SafeUiError {
  const candidate = readObjectProperty(error, "data") ?? error;
  const parsed = publicErrorPayloadSchema.safeParse(candidate);
  if (!parsed.success) {
    return { message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE };
  }
  return {
    message: WORKSPACE_SETTINGS_ERROR_MESSAGE,
    requestId: parsed.data.requestId,
  };
}
