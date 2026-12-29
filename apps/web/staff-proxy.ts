import { staffConsoleAccessPath } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import {
  CONFIG_HISTORY_PATH,
  CONFIG_INTERNAL_PREFIX,
  CONFIG_PUBLISH_PATH,
  CONFIG_REPAIR_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_ROLLBACK_PATH,
  READINESS_PATH,
} from "@acme/config";
import { safeFetch } from "@acme/http";
import { copyResponseHeaders, pickHeaders, readCappedBody } from "./proxy-headers.ts";
import { sameOrigin } from "./sign-in-session.ts";

const staffForwardMethods = new Map<string, "GET" | "POST">([
  [CONFIG_HISTORY_PATH, "GET"],
  [staffConsoleAccessPath, "GET"],
  [CONFIG_REVIEW_PATH, "POST"],
  [CONFIG_PUBLISH_PATH, "POST"],
  [CONFIG_ROLLBACK_PATH, "POST"],
  [CONFIG_REPAIR_PATH, "POST"],
  [READINESS_PATH, "GET"],
]);

const forwardedRequestHeaders = ["content-type", "accept", "x-request-id"] as const;
const forwardedResponseHeaders = ["content-type", "x-request-id", "cache-control", "retry-after"] as const;

export type StaffProxyTarget = { apiOrigin: string; deadlineMs: number; maxRequestBytes: number };

export function isStaffForwardPath(path: string): boolean {
  return (
    staffForwardMethods.has(path) ||
    path === CONFIG_INTERNAL_PREFIX ||
    path.startsWith(`${CONFIG_INTERNAL_PREFIX}/`)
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

type AuthorizedStaffRequest = { path: string; method: "GET" | "POST"; authorization: string };

function authorizeStaffRequest(request: Request): AuthorizedStaffRequest | Response {
  const path = new URL(request.url).pathname;
  const method = staffForwardMethods.get(path);
  if (method === undefined) return new Response(null, { status: 404 });
  if (request.method !== method) return new Response(null, { status: 405, headers: { allow: method } });
  if (!isSameOriginStaffRequest(request)) return new Response(null, { status: 401 });
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  return authorization === undefined ? new Response(null, { status: 401 }) : { path, method, authorization };
}

/**
 * Forwards same-origin staff configuration commands and readiness checks from the workspace host
 * to the API, sending the host-only session cookie as a bearer credential without exposing it to scripts.
 */
export async function forwardStaffRequest(target: StaffProxyTarget, request: Request): Promise<Response> {
  const authorized = authorizeStaffRequest(request);
  if (authorized instanceof Response) return authorized;
  const body = authorized.method === "POST" ? await readCappedBody(request, target.maxRequestBytes) : undefined;
  if (body === "too-large") return new Response(null, { status: 413 });

  const upstream = await safeFetch(`${target.apiOrigin}${authorized.path}`, {
    method: authorized.method,
    headers: { authorization: authorized.authorization, ...pickHeaders(request.headers, forwardedRequestHeaders) },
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
  return new Response(responseBody, {
    status,
    headers: copyResponseHeaders(upstreamHeaders, forwardedResponseHeaders),
  });
}
