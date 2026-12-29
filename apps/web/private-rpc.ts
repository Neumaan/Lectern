import { isPrivateRpcPath, privateAccessErrors, privateRpcPrefix } from "@acme/api-contract";
import { workspaceCookieAuthorization, workspaceSessionTiming } from "@acme/auth";
import { safeFetch, type RawResponse } from "@acme/http";
import { copyResponseHeaders, pickHeaders, readCappedBody } from "./proxy-headers.ts";
import { sameOrigin } from "./sign-in-session.ts";

/** A renewed session: the credential for the API, and the cookie that installs it in the browser. */
type RenewedSession = { authorization: string; cookie: string };

/** Where forwarded private RPC calls go, their limits, and how an expired session is renewed. */
export type PrivateRpcTarget = {
  apiOrigin: string;
  deadlineMs: number;
  maxRequestBytes: number;
  now: () => Date;
  renew: (authorization: string, secure: boolean) => Promise<RenewedSession | undefined>;
};

const copiedRequestHeaders = ["content-type", "accept", "accept-language", "x-request-id"] as const;
const copiedResponseHeaders = ["content-type", "retry-after", "x-request-id"] as const;

function jsonError(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function resolveUpstreamUrl(apiOrigin: string, requestUrl: URL) {
  const callable = (path: string) => isPrivateRpcPath(path) && path !== privateRpcPrefix;
  if (requestUrl.pathname.includes("%") || !callable(requestUrl.pathname)) return undefined;
  const upstream = new URL(`${requestUrl.pathname}${requestUrl.search}`, apiOrigin);
  return upstream.origin === new URL(apiOrigin).origin && callable(upstream.pathname) ? upstream : undefined;
}

type AuthorizedTarget = { upstream: URL; authorization: string; secure: boolean };

function authorizePrivateRpc(target: PrivateRpcTarget, request: Request): AuthorizedTarget | Response {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = sameOrigin(request);
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (origin === undefined || authorization === undefined) {
    return jsonError(privateAccessErrors.unauthorized, 401);
  }
  const upstream = resolveUpstreamUrl(target.apiOrigin, new URL(request.url));
  if (upstream === undefined) return jsonError(privateAccessErrors.unavailable, 404);
  return { upstream, authorization, secure: origin.startsWith("https://") };
}

type RpcCall = { upstream: URL; headers: Record<string, string>; body: Uint8Array<ArrayBuffer> | undefined };

function send({ upstream, headers, body }: RpcCall, authorization: string, deadlineMs: number) {
  return safeFetch(upstream.href, {
    method: "POST",
    headers: { authorization, ...headers },
    ...(body === undefined ? {} : { body }),
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs,
  });
}

/**
 * A page open past its session's lifetime renews it here, as a page load would. The API refuses an expired session
 * before it runs the procedure, so the call is safe to send again.
 */
async function renewExpired(target: PrivateRpcTarget, { authorization, secure }: AuthorizedTarget) {
  const timing = workspaceSessionTiming(authorization, target.now().getTime());
  return timing !== undefined && timing.remainingSeconds <= 0 ? target.renew(authorization, secure) : undefined;
}

function rpcReply({ status, headers: upstreamHeaders, bytes }: RawResponse, renewed: RenewedSession | undefined) {
  const headers = copyResponseHeaders(upstreamHeaders, copiedResponseHeaders);
  if (renewed !== undefined) headers.append("set-cookie", renewed.cookie);
  const nullBody = bytes.byteLength === 0 || status === 204 || status === 304;
  return new Response(nullBody ? null : new Uint8Array(bytes), { status, headers });
}

export async function forwardPrivateRpc(target: PrivateRpcTarget, request: Request): Promise<Response> {
  const authorized = authorizePrivateRpc(target, request);
  if (authorized instanceof Response) return authorized;
  const body = await readCappedBody(request, target.maxRequestBytes);
  if (body === "too-large") return new Response(null, { status: 413 });

  const call = {
    upstream: authorized.upstream,
    headers: pickHeaders(request.headers, copiedRequestHeaders),
    body,
  };
  let forwarded = await send(call, authorized.authorization, target.deadlineMs);
  let renewed: RenewedSession | undefined;
  if (forwarded.isOk() && forwarded.value.status === 401) {
    renewed = await renewExpired(target, authorized);
    if (renewed !== undefined) forwarded = await send(call, renewed.authorization, target.deadlineMs);
  }
  if (forwarded.isErr()) {
    const headers = new Headers(renewed === undefined ? undefined : { "set-cookie": renewed.cookie });
    return new Response(null, { status: forwarded.error.code === "TIMEOUT" ? 504 : 502, headers });
  }
  return rpcReply(forwarded.value, renewed);
}
