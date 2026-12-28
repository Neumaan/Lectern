import { configHistoryResponseSchema, serviceErrorPayloadSchema } from "@acme/api-contract";
import { CONFIG_HISTORY_PATH } from "@acme/config";
import { safeFetch } from "@acme/http";
import type { z } from "zod";

/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment, passed in by the build. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

export type ConfigHistory = z.infer<typeof configHistoryResponseSchema>;

export type ConfigHistoryResult =
  | { readonly kind: "ok"; readonly data: ConfigHistory }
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

function parseRequestId(bytes: Uint8Array): string | undefined {
  const parsed = serviceErrorPayloadSchema.safeParse(decodeJson(bytes), { jitless: true });
  return parsed.success ? parsed.data.requestId : undefined;
}

/** Loads configuration history through the same-origin workspace-host forwarder. */
export async function fetchConfigHistory(
  signal?: AbortSignal,
  deadlineMs = __SIGN_IN_HANDOFF_DEADLINE_MS__,
): Promise<ConfigHistoryResult> {
  const result = await safeFetch(new URL(CONFIG_HISTORY_PATH, window.location.origin).href, {
    method: "GET",
    headers: { accept: "application/json" },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs,
    ...(signal === undefined ? {} : { signal }),
  });
  if (result.isErr()) return { kind: "error" };

  const { status, bytes } = result.value;
  if (status === 401) return { kind: "signed-out" };
  if (status === 404) return { kind: "not-found" };
  if (status === 403) {
    const parsed = serviceErrorPayloadSchema.safeParse(decodeJson(bytes), { jitless: true });
    if (parsed.success && parsed.data.code === "REVERIFICATION_REQUIRED") {
      return { kind: "reverification-required", requestId: parsed.data.requestId };
    }
    return { kind: "not-found" };
  }
  if (status !== 200) {
    const requestId = parseRequestId(bytes);
    return requestId === undefined ? { kind: "error" } : { kind: "error", requestId };
  }

  const parsed = configHistoryResponseSchema.safeParse(decodeJson(bytes), { jitless: true });
  if (!parsed.success) return { kind: "error" };
  return { kind: "ok", data: parsed.data };
}
