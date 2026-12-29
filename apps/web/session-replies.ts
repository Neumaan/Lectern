import { serviceErrorPayloadSchema } from "@acme/api-contract";
import type { RawResponse } from "@acme/http";
import type { z } from "zod";
import { copyResponseHeaders } from "./proxy-headers.ts";

export type Reporter = (message: string) => void;

/** Reads an API answer against its contract. An answer that breaks the contract is reported and yields nothing. */
export function readContractJson<T>(
  bytes: Uint8Array,
  schema: Pick<z.ZodType<T>, "safeParse">,
  reader: { api: string; warn: Reporter },
): T | undefined {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    reader.warn(`The ${reader.api} API returned malformed JSON.`);
    return undefined;
  }
  const parsed = schema.safeParse(value, { jitless: true });
  if (parsed.success) return parsed.data;
  reader.warn(`The ${reader.api} API returned an unexpected body.`);
  return undefined;
}

/** Passes a rate-limit refusal on, with the time to wait, so the page can say when to try again. */
export function rateLimitedReply(upstream: RawResponse, reader: { api: string; warn: Reporter }): Response {
  const headers = copyResponseHeaders(upstream.headers, ["retry-after"]);
  const payload = readContractJson(upstream.bytes, serviceErrorPayloadSchema, reader);
  return payload?.code === "RATE_LIMITED"
    ? Response.json(payload, { status: 429, headers })
    : new Response(null, { status: 429, headers });
}
