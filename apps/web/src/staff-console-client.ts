import {
  configCommandOutcomeSchema,
  configHistoryResponseSchema,
  configRepairOutcomeSchema,
  configReviewResponseSchema,
  serviceErrorPayloadSchema,
  type configPublishRequestSchema,
  type configRepairDeliveryRequestSchema,
  type configReviewRequestSchema,
  type configRollbackRequestSchema,
} from "@acme/api-contract";
import { CONFIG_HISTORY_PATH, CONFIG_INTERNAL_PREFIX, READINESS_PATH } from "@acme/config";
import { safeFetch } from "@acme/http";
import { z } from "zod";

/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

const reviewPath = `${CONFIG_INTERNAL_PREFIX}/review`;
const publishPath = `${CONFIG_INTERNAL_PREFIX}/publish`;
const rollbackPath = `${CONFIG_INTERNAL_PREFIX}/rollback`;
const repairDeliveryPath = `${CONFIG_INTERNAL_PREFIX}/repair-delivery`;

const readyResponseSchema = z.object({ status: z.literal("ready") });
const unavailableResponseSchema = z.object({ status: z.literal("unavailable") });

export type ConfigHistory = z.infer<typeof configHistoryResponseSchema>;
export type ConfigReviewRequest = z.infer<typeof configReviewRequestSchema>;
export type ConfigReviewResponse = z.infer<typeof configReviewResponseSchema>;
export type ConfigPublishRequest = z.infer<typeof configPublishRequestSchema>;
export type ConfigRollbackRequest = z.infer<typeof configRollbackRequestSchema>;
export type ConfigRepairDeliveryRequest = z.infer<typeof configRepairDeliveryRequestSchema>;
export type ConfigCommandOutcome = z.infer<typeof configCommandOutcomeSchema>;
export type ConfigRepairOutcome = z.infer<typeof configRepairOutcomeSchema>;

export type StaffRequestOptions = {
  readonly signal?: AbortSignal;
  readonly deadlineMs?: number;
};

export type ConfigHistoryResult =
  | { readonly kind: "ok"; readonly data: ConfigHistory }
  | { readonly kind: "not-found" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "reverification-required"; readonly requestId?: string }
  | { readonly kind: "error"; readonly requestId?: string };

export type StaffActionResult<T> =
  | { readonly kind: "ok"; readonly data: T }
  | { readonly kind: "not-found" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "reverification-required"; readonly requestId?: string }
  | { readonly kind: "conflict"; readonly requestId?: string }
  | { readonly kind: "error"; readonly requestId?: string };

export type ReadinessResult =
  | { readonly kind: "ready" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "not-found" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "reverification-required"; readonly requestId?: string }
  | { readonly kind: "error"; readonly requestId?: string };

function decodeJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function parseErrorPayload(bytes: Uint8Array) {
  const parsed = serviceErrorPayloadSchema.safeParse(decodeJson(bytes), { jitless: true });
  return parsed.success ? parsed.data : undefined;
}

function withRequestId<K extends "error" | "conflict" | "reverification-required">(
  kind: K,
  requestId: string | undefined,
): { readonly kind: K; readonly requestId?: string } {
  return requestId === undefined ? { kind } : { kind, requestId };
}

function mapCommonError(
  status: number,
  bytes: Uint8Array,
):
  | { readonly kind: "not-found" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "reverification-required"; readonly requestId?: string }
  | { readonly kind: "conflict"; readonly requestId?: string }
  | undefined {
  if (status === 401) return { kind: "signed-out" };
  if (status === 404) return { kind: "not-found" };
  if (status === 403) {
    const error = parseErrorPayload(bytes);
    if (error?.code === "REVERIFICATION_REQUIRED") {
      return withRequestId("reverification-required", error.requestId);
    }
    return { kind: "not-found" };
  }
  if (status === 409) {
    return withRequestId("conflict", parseErrorPayload(bytes)?.requestId);
  }
  return undefined;
}

async function sendStaffJson<T>(
  path: string,
  method: "GET" | "POST",
  schema: Pick<z.ZodType<T>, "safeParse">,
  options: StaffRequestOptions & {
    readonly json?: unknown;
    readonly okStatuses?: readonly number[];
  } = {},
): Promise<StaffActionResult<T>> {
  const deadlineMs = options.deadlineMs ?? __SIGN_IN_HANDOFF_DEADLINE_MS__;
  const result = await safeFetch(new URL(path, window.location.origin).href, {
    method,
    headers: { accept: "application/json" },
    ...(options.json === undefined ? {} : { json: options.json }),
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  });
  if (result.isErr()) return { kind: "error" };

  const { status, bytes } = result.value;
  const common = mapCommonError(status, bytes);
  if (common !== undefined) return common;

  const okStatuses = options.okStatuses ?? [200];
  if (!okStatuses.includes(status)) {
    return withRequestId("error", parseErrorPayload(bytes)?.requestId);
  }

  const parsed = schema.safeParse(decodeJson(bytes), { jitless: true });
  if (!parsed.success) return { kind: "error" };
  return { kind: "ok", data: parsed.data };
}

/** Loads configuration history through the same-origin workspace-host forwarder. */
export async function fetchConfigHistory(
  signal?: AbortSignal,
  deadlineMs = __SIGN_IN_HANDOFF_DEADLINE_MS__,
): Promise<ConfigHistoryResult> {
  const result = await sendStaffJson(CONFIG_HISTORY_PATH, "GET", configHistoryResponseSchema, {
    deadlineMs,
    ...(signal === undefined ? {} : { signal }),
  });
  if (result.kind === "conflict") {
    return withRequestId("error", result.requestId);
  }
  return result;
}

/** Reviews candidate settings changes against the active version. */
export function reviewConfig(
  request: ConfigReviewRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigReviewResponse>> {
  return sendStaffJson(reviewPath, "POST", configReviewResponseSchema, { ...options, json: request });
}

/** Publishes a new settings version with an optimistic expected version and idempotency key. */
export function publishConfig(
  request: ConfigPublishRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigCommandOutcome>> {
  return sendStaffJson(publishPath, "POST", configCommandOutcomeSchema, {
    ...options,
    json: request,
    okStatuses: [200, 202],
  });
}

/** Rolls back settings to a retained version with a reason and idempotency key. */
export function rollbackConfig(
  request: ConfigRollbackRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigCommandOutcome>> {
  return sendStaffJson(rollbackPath, "POST", configCommandOutcomeSchema, {
    ...options,
    json: request,
    okStatuses: [200, 202],
  });
}

/** Repairs pending public settings delivery for the active or specified version. */
export function repairConfigDelivery(
  request: ConfigRepairDeliveryRequest = {},
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigRepairOutcome>> {
  return sendStaffJson(repairDeliveryPath, "POST", configRepairOutcomeSchema, {
    ...options,
    json: request,
    okStatuses: [200, 202],
  });
}

/** Checks database readiness through the staff-only `/readyz` forwarder. */
export async function checkReadiness(options?: StaffRequestOptions): Promise<ReadinessResult> {
  const deadlineMs = options?.deadlineMs ?? __SIGN_IN_HANDOFF_DEADLINE_MS__;
  const result = await safeFetch(new URL(READINESS_PATH, window.location.origin).href, {
    method: "GET",
    headers: { accept: "application/json" },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs,
    ...(options?.signal === undefined ? {} : { signal: options.signal }),
  });
  if (result.isErr()) return { kind: "error" };

  const { status, bytes } = result.value;
  if (status === 401) return { kind: "signed-out" };
  if (status === 404) return { kind: "not-found" };
  if (status === 403) {
    const error = parseErrorPayload(bytes);
    if (error?.code === "REVERIFICATION_REQUIRED") {
      return withRequestId("reverification-required", error.requestId);
    }
    return { kind: "not-found" };
  }
  const payload = decodeJson(bytes);
  if (status === 200 && readyResponseSchema.safeParse(payload, { jitless: true }).success) {
    return { kind: "ready" };
  }
  if (status === 503 && unavailableResponseSchema.safeParse(payload, { jitless: true }).success) {
    return { kind: "unavailable" };
  }
  return withRequestId("error", parseErrorPayload(bytes)?.requestId);
}
