import {
  configCommandOutcomeSchema,
  configErrorPayloadSchema,
  configHistoryResponseSchema,
  configRepairOutcomeSchema,
  configReviewResponseSchema,
  readinessResponseSchema,
  readinessUnavailableResponseSchema,
  staffConsoleAccessPath,
  type ConfigCommandOutcome,
  type ConfigErrorPayload,
  type ConfigHistory,
  type ConfigPublishRequest,
  type ConfigRepairDeliveryRequest,
  type ConfigRepairOutcome,
  type ConfigReviewRequest,
  type ConfigReviewResponse,
  type ConfigRollbackRequest,
} from "@acme/api-contract";
import {
  CONFIG_HISTORY_PATH,
  CONFIG_BILLING_ACCEPT,
  CONFIG_INTERNAL_PREFIX,
  CONFIG_PUBLISH_PATH,
  CONFIG_REPAIR_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_ROLLBACK_PATH,
  READINESS_PATH,
} from "@acme/config";
import { safeFetch, type RawResponse } from "@acme/http";

export type {
  ConfigCommandOutcome,
  ConfigHistory,
  ConfigPublishRequest,
  ConfigRepairDeliveryRequest,
  ConfigRepairOutcome,
  ConfigReviewRequest,
  ConfigReviewResponse,
  ConfigRollbackRequest,
};

/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

export type StaffRequestOptions = {
  readonly signal?: AbortSignal;
  readonly deadlineMs?: number;
};

export type CatalogRefusal = NonNullable<ConfigErrorPayload["catalogRefusal"]>;

export type StaffCommonError =
  | { readonly kind: "not-found" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "reverification-required"; readonly requestId?: string }
  | { readonly kind: "rate-limited"; readonly retryAfterSeconds?: number; readonly requestId?: string }
  | { readonly kind: "conflict"; readonly requestId?: string }
  | { readonly kind: "error"; readonly requestId?: string; readonly catalogRefusal?: CatalogRefusal };

export type ConfigHistoryResult =
  | { readonly kind: "ok"; readonly data: ConfigHistory }
  | Exclude<StaffCommonError, { readonly kind: "conflict" }>;

export type StaffConsoleResult = ConfigHistoryResult | { kind: "admitted-without-history" };

export type StaffActionResult<T> = { readonly kind: "ok"; readonly data: T } | StaffCommonError;

export type ReadinessResult =
  | { readonly kind: "ready" }
  | { readonly kind: "unavailable" }
  | Exclude<StaffCommonError, { readonly kind: "conflict" }>;

function decodeJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function parseErrorPayload(bytes: Uint8Array) {
  const parsed = configErrorPayloadSchema.safeParse(decodeJson(bytes), { jitless: true });
  return parsed.success ? parsed.data : undefined;
}

function parseRetryAfterSeconds(headers: Headers): number | undefined {
  const raw = headers.get("retry-after")?.trim();
  if (raw === undefined || !/^\d+$/u.test(raw)) return undefined;
  const seconds = Number(raw);
  return Number.isSafeInteger(seconds) ? seconds : undefined;
}

function withRequestId<K extends "error" | "conflict" | "reverification-required">(
  kind: K,
  requestId: string | undefined,
): { readonly kind: K; readonly requestId?: string } {
  return requestId === undefined ? { kind } : { kind, requestId };
}

function mapRateLimited(response: RawResponse): Exclude<StaffCommonError, { readonly kind: "error" }> {
  const retryAfterSeconds = parseRetryAfterSeconds(response.headers);
  const requestId = parseErrorPayload(response.bytes)?.requestId;
  return {
    kind: "rate-limited",
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    ...(requestId === undefined ? {} : { requestId }),
  };
}

function mapForbidden(bytes: Uint8Array): Exclude<StaffCommonError, { readonly kind: "error" }> {
  const error = parseErrorPayload(bytes);
  return error?.code === "REVERIFICATION_REQUIRED"
    ? withRequestId("reverification-required", error.requestId)
    : { kind: "not-found" };
}

function mapCommonError(response: RawResponse): Exclude<StaffCommonError, { readonly kind: "error" }> | undefined {
  if (response.status === 401) return { kind: "signed-out" };
  if (response.status === 404) return { kind: "not-found" };
  if (response.status === 409) return withRequestId("conflict", parseErrorPayload(response.bytes)?.requestId);
  if (response.status === 429) return mapRateLimited(response);
  if (response.status === 403) return mapForbidden(response.bytes);
  return undefined;
}

async function sendStaffRaw(
  path: string,
  method: "GET" | "POST",
  options: StaffRequestOptions & { readonly json?: unknown } = {},
): Promise<RawResponse | undefined> {
  const result = await safeFetch(new URL(path, window.location.origin).href, {
    method,
    headers: {
      accept: path.startsWith(`${CONFIG_INTERNAL_PREFIX}/`) ? CONFIG_BILLING_ACCEPT : "application/json",
    },
    ...(options.json === undefined ? {} : { json: options.json }),
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: options.deadlineMs ?? __SIGN_IN_HANDOFF_DEADLINE_MS__,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  });
  return result.isOk() ? result.value : undefined;
}

function actionError(bytes: Uint8Array) {
  const payload = parseErrorPayload(bytes);
  const error = withRequestId("error", payload?.requestId);
  return payload?.catalogRefusal ? { ...error, catalogRefusal: payload.catalogRefusal } : error;
}

async function sendStaffJson<T>(
  path: string,
  method: "GET" | "POST",
  decode: (value: unknown) => T | undefined,
  options: StaffRequestOptions & {
    readonly json?: unknown;
    readonly okStatuses?: readonly number[];
  } = {},
): Promise<StaffActionResult<T>> {
  const response = await sendStaffRaw(path, method, options);
  if (response === undefined) return { kind: "error" };
  const common = mapCommonError(response);
  if (common !== undefined) return common;
  const okStatuses = options.okStatuses ?? [200];
  if (!okStatuses.includes(response.status)) {
    return actionError(response.bytes);
  }
  const data = decode(decodeJson(response.bytes));
  return data === undefined ? { kind: "error" } : { kind: "ok", data };
}

/** Loads configuration history through the same-origin workspace-host forwarder. */
export async function fetchConfigHistory(
  signal?: AbortSignal,
  deadlineMs = __SIGN_IN_HANDOFF_DEADLINE_MS__,
): Promise<ConfigHistoryResult> {
  const result = await sendStaffJson(
    CONFIG_HISTORY_PATH,
    "GET",
    (value) => {
      const parsed = configHistoryResponseSchema.safeParse(value, { jitless: true });
      return parsed.success ? parsed.data : undefined;
    },
    { deadlineMs, ...(signal === undefined ? {} : { signal }) },
  );
  return result.kind === "conflict" ? withRequestId("error", result.requestId) : result;
}

export async function loadStaffConsole(signal: AbortSignal): Promise<StaffConsoleResult> {
  const history = await fetchConfigHistory(signal);
  if (history.kind !== "not-found") return history;
  const admission = await sendStaffRaw(staffConsoleAccessPath, "GET", { signal });
  if (admission?.status === 204) return { kind: "admitted-without-history" };
  if (admission?.status === 401) return { kind: "signed-out" };
  return history;
}

/** Reviews candidate settings changes against the active version. */
export function reviewConfig(
  request: ConfigReviewRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigReviewResponse>> {
  return sendStaffJson(
    CONFIG_REVIEW_PATH,
    "POST",
    (value) => {
      const parsed = configReviewResponseSchema.safeParse(value, { jitless: true });
      return parsed.success ? parsed.data : undefined;
    },
    { ...options, json: request },
  );
}

function postConfigCommand(
  path: string,
  request: ConfigPublishRequest | ConfigRollbackRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigCommandOutcome>> {
  return sendStaffJson(
    path,
    "POST",
    (value) => {
      const parsed = configCommandOutcomeSchema.safeParse(value, { jitless: true });
      return parsed.success ? parsed.data : undefined;
    },
    { ...options, json: request, okStatuses: [200, 202] },
  );
}

/** Publishes a new settings version with an optimistic expected version and idempotency key. */
export function publishConfig(
  request: ConfigPublishRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigCommandOutcome>> {
  return postConfigCommand(CONFIG_PUBLISH_PATH, request, options);
}

/** Rolls back settings to a retained version with a reason and idempotency key. */
export function rollbackConfig(
  request: ConfigRollbackRequest,
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigCommandOutcome>> {
  return postConfigCommand(CONFIG_ROLLBACK_PATH, request, options);
}

/** Repairs pending public settings delivery for the active or specified version. */
export function repairConfigDelivery(
  request: ConfigRepairDeliveryRequest = {},
  options?: StaffRequestOptions,
): Promise<StaffActionResult<ConfigRepairOutcome>> {
  return sendStaffJson(
    CONFIG_REPAIR_PATH,
    "POST",
    (value) => {
      const parsed = configRepairOutcomeSchema.safeParse(value, { jitless: true });
      return parsed.success ? parsed.data : undefined;
    },
    { ...options, json: request, okStatuses: [200, 202] },
  );
}

/** Checks database readiness through the staff-only `/readyz` forwarder. */
export async function checkReadiness(options?: StaffRequestOptions): Promise<ReadinessResult> {
  const response = await sendStaffRaw(READINESS_PATH, "GET", options);
  if (response === undefined) return { kind: "error" };
  const common = mapCommonError(response);
  if (common !== undefined && common.kind !== "conflict") return common;
  const payload = decodeJson(response.bytes);
  if (response.status === 200 && readinessResponseSchema.safeParse(payload, { jitless: true }).success) {
    return { kind: "ready" };
  }
  if (
    response.status === 503 &&
    readinessUnavailableResponseSchema.safeParse(payload, { jitless: true }).success
  ) {
    return { kind: "unavailable" };
  }
  return withRequestId("error", parseErrorPayload(response.bytes)?.requestId);
}
