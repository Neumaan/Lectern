import { defaultPublicContent } from "@acme/config";
import { z } from "zod";

export const WORKSPACE_SETTINGS_ERROR_MESSAGE = defaultPublicContent.copy.settingsErrorMessage;
export const WORKSPACE_SETTINGS_FALLBACK_MESSAGE = defaultPublicContent.copy.settingsFallbackMessage;
export const VALIDATION_ERROR_MESSAGE = "Check the highlighted fields and try again.";
export const FIELD_ISSUE_MESSAGE = "Check this field and enter a valid value.";
export const INTERNAL_ERROR_MESSAGE = "Something went wrong. Try again.";
export const FORBIDDEN_ORIGIN_MESSAGE = "Origin is not allowed.";
export const FORBIDDEN_ACTION_MESSAGE = "You do not have permission for this action.";
export const RECORD_NOT_FOUND_MESSAGE = "The requested record was not found.";
export const RATE_LIMITED_MESSAGE = "Too many requests. Try again shortly.";

export const WORKSPACE_SETTINGS_UNAVAILABLE_MESSAGE = "Public settings are unavailable. Try again.";
export const publicErrorCodeSchema = z.enum(["VALIDATION_ERROR", "FORBIDDEN", "INTERNAL_ERROR"]);
export const serviceErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "FORBIDDEN",
  "REVERIFICATION_REQUIRED",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

const fieldIssueCodeSchema = z.enum(["required", "too_long", "not_offered", "rejected", "incorrect", "expired"]);

/**
 * What is wrong with one submitted field. The page chooses its published copy by `code`, so `message` is only a
 * generic text for other callers. `limit` is the length a `too_long` value has to fit.
 */
export const publicFieldIssueSchema = z
  .object({
    path: z.string().min(1),
    message: z.string().min(1),
    code: fieldIssueCodeSchema.optional(),
    limit: z.number().int().positive().optional(),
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

export const serviceErrorPayloadSchema = z
  .object({
    code: serviceErrorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    issues: z.array(publicFieldIssueSchema).optional(),
  })
  .strict();

export type PublicErrorCode = z.infer<typeof publicErrorCodeSchema>;
export type ServiceErrorCode = z.infer<typeof serviceErrorCodeSchema>;
export type FieldIssueCode = z.infer<typeof fieldIssueCodeSchema>;
export type PublicFieldIssue = z.infer<typeof publicFieldIssueSchema>;
export type PublicErrorPayload = z.infer<typeof publicErrorPayloadSchema>;
export type ServiceErrorPayload = z.infer<typeof serviceErrorPayloadSchema>;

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
export function resolveWorkspaceSettingsError(
  error: unknown,
  messages?: { errorMessage?: string; fallbackMessage?: string },
): SafeUiError {
  const candidate = readObjectProperty(error, "data") ?? error;
  const parsed = serviceErrorPayloadSchema.safeParse(candidate);
  if (!parsed.success) {
    return { message: messages?.fallbackMessage ?? WORKSPACE_SETTINGS_FALLBACK_MESSAGE };
  }
  return {
    message: messages?.errorMessage ?? WORKSPACE_SETTINGS_ERROR_MESSAGE,
    requestId: parsed.data.requestId,
  };
}
