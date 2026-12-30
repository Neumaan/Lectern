import { safeFetch, type HttpBudget, type HttpError } from "@acme/http";
import type { z } from "zod";

export type DodoSettings = HttpBudget & {
  apiBaseUrl: string;
  apiKey: string;
  /** Told of every failed call by code and HTTP status only, so the caller can log it. */
  onFailure?: (failure: { code: HttpError["code"]; status?: number | undefined }) => void;
};

/**
 * A read, or a change with the stored key that stops Dodo from running a repeated request twice.
 * Source: https://docs.dodopayments.com/api-reference/idempotency.md
 */
type DodoRequest<T> = {
  path: `/${string}`;
  schema: Pick<z.ZodType<T>, "safeParse">;
  signal?: AbortSignal;
} & ({ method?: "GET" } | { method: "POST" | "PUT" | "PATCH"; json: unknown; idempotencyKey: string });

/** Every call to Dodo. It answers the parsed body or a typed failure, and only reads are retried. */
export async function requestDodo<T>(settings: DodoSettings, request: DodoRequest<T>) {
  const { apiBaseUrl, apiKey, onFailure, ...budget } = settings;
  const { path, schema, signal, ...call } = request;
  const change = "json" in call ? call : undefined;
  const result = await safeFetch(`${apiBaseUrl}${path}`, {
    ...budget,
    method: call.method ?? "GET",
    schema,
    headers: {
      authorization: `Bearer ${apiKey}`,
      ...(change && { "idempotency-key": change.idempotencyKey }),
    },
    ...(change && { json: change.json }),
    ...(signal && { signal }),
  });
  if (result.isErr()) {
    const { error } = result;
    onFailure?.({ code: error.code, status: "status" in error ? error.status : undefined });
  }
  return result;
}
