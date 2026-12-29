import {
  publicErrorPayloadSchema,
  serviceErrorPayloadSchema,
  type FieldIssueCode,
  type PublicFieldIssue,
} from "@acme/api-contract";
import { formatCopy } from "@acme/config";

/** The published copy for each problem a field can have. `{max}` stands for the length the API enforced. */
export type FieldMessages = Readonly<Partial<Record<FieldIssueCode, string>>>;

function errorPayload(error: unknown): unknown {
  return typeof error === "object" && error !== null ? Reflect.get(error, "data") : undefined;
}

/** Names the problem in published copy. The API's own text is for other callers, so it never reaches the page. */
function issueMessage(issues: readonly PublicFieldIssue[] | undefined, path: string, messages: FieldMessages) {
  const issue = issues?.find((item) => item.path === path);
  const template = issue?.code === undefined ? undefined : messages[issue.code];
  if (issue === undefined || template === undefined) return undefined;
  if (issue.limit !== undefined) return formatCopy(template, { max: issue.limit });
  return issue.code === "too_long" ? undefined : template;
}

export function readFieldError(error: unknown, path: string, messages: FieldMessages, fallback: string): string {
  const parsed = publicErrorPayloadSchema.safeParse(errorPayload(error), { jitless: true });
  return parsed.success ? (issueMessage(parsed.data.issues, path, messages) ?? fallback) : fallback;
}

export function readServiceError(
  error: unknown,
  path: string,
  messages: FieldMessages,
  fallback: string,
): { reauthRequired: true } | { reauthRequired: false; message: string } {
  const parsed = serviceErrorPayloadSchema.safeParse(errorPayload(error), { jitless: true });
  if (!parsed.success) return { reauthRequired: false, message: fallback };
  if (parsed.data.code === "REVERIFICATION_REQUIRED") return { reauthRequired: true };
  return { reauthRequired: false, message: issueMessage(parsed.data.issues, path, messages) ?? fallback };
}
