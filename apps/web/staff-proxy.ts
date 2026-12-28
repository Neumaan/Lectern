import { workspaceCookieAuthorization } from "@acme/auth";
import { CONFIG_HISTORY_PATH, CONFIG_INTERNAL_PREFIX, READINESS_PATH } from "@acme/config";
import { safeFetch } from "@acme/http";
import { sameOrigin } from "./sign-in-session.ts";

/** Maximum request body accepted by the workspace-host staff forwarder (1 MiB). */
export const MAX_STAFF_PROXY_BODY_BYTES = 1_048_576;

const staffForwardMethods = new Map<string, "GET" | "POST">([
  [CONFIG_HISTORY_PATH, "GET"],
  [`${CONFIG_INTERNAL_PREFIX}/review`, "POST"],
  [`${CONFIG_INTERNAL_PREFIX}/publish`, "POST"],
  [`${CONFIG_INTERNAL_PREFIX}/rollback`, "POST"],
  [`${CONFIG_INTERNAL_PREFIX}/repair-delivery`, "POST"],
  [READINESS_PATH, "GET"],
]);

const forwardedRequestHeaders = ["content-type", "accept", "x-request-id"] as const;
const forwardedResponseHeaders = ["content-type", "x-request-id", "cache-control", "retry-after"] as const;

export type StaffProxyTarget = { apiOrigin: string; deadlineMs: number };

export function isStaffForwardPath(path: string): boolean {
  return (
    path === READINESS_PATH || path === CONFIG_INTERNAL_PREFIX || path.startsWith(`${CONFIG_INTERNAL_PREFIX}/`)
  );
}

function isSameOriginStaffRequest(request: Request): boolean {
  // Mutating requests use the exact Origin + Sec-Fetch-Site check as POST /sign-in/session.
  if (request.method === "POST") return sameOrigin(request) !== undefined;
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  if (origin !== null) return sameOrigin(request) !== undefined;
  // Browsers omit Origin on same-origin GET fetches and send Sec-Fetch-Site: same-origin.
  return site === "same-origin";
}

function buildUpstreamHeaders(request: Request, authorization: string): Record<string, string> {
  const headers: Record<string, string> = { authorization };
  for (const name of forwardedRequestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  return headers;
}

function buildClientHeaders(upstream: Headers): Headers {
  const headers = new Headers();
  for (const name of forwardedResponseHeaders) {
    const value = upstream.get(name);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

/**
 * Forwards same-origin staff configuration commands and readiness checks from the workspace host
 * to the API, sending the host-only session cookie as a bearer credential without exposing it to scripts.
 */
export async function forwardStaffRequest(target: StaffProxyTarget, request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  const expectedMethod = staffForwardMethods.get(path);
  if (expectedMethod === undefined) return new Response(null, { status: 404 });
  if (request.method !== expectedMethod) {
    return new Response(null, { status: 405, headers: { allow: expectedMethod } });
  }
  if (!isSameOriginStaffRequest(request)) return new Response(null, { status: 401 });
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (authorization === undefined) return new Response(null, { status: 401 });

  let body: Uint8Array<ArrayBuffer> | undefined;
  if (expectedMethod === "POST") {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_STAFF_PROXY_BODY_BYTES) {
      return new Response(null, { status: 413 });
    }
    if (bytes.byteLength > 0) body = bytes;
  }

  const upstream = await safeFetch(`${target.apiOrigin}${path}`, {
    method: expectedMethod,
    headers: buildUpstreamHeaders(request, authorization),
    ...(body === undefined ? {} : { body }),
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: target.deadlineMs,
  });
  if (upstream.isErr()) {
    return Response.json(
      { code: "SERVICE_UNAVAILABLE", message: "The workspace service is unavailable." },
      { status: 503 },
    );
  }

  const { status, headers: upstreamHeaders, bytes } = upstream.value;
  const responseBody = status === 204 || status === 304 ? null : new Uint8Array(bytes);
  return new Response(responseBody, { status, headers: buildClientHeaders(upstreamHeaders) });
}
