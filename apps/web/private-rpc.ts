import { privateAccessErrors, privateRpcPrefix } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import { safeFetch } from "@acme/http";
import { sameOrigin } from "./sign-in-session.ts";

/** Where forwarded private RPC calls go, and how long the workspace waits for each call. */
export type PrivateRpcTarget = { apiOrigin: string; deadlineMs: number };

const privateRpcBase = `${privateRpcPrefix}/`;
const copiedResponseHeaders = ["content-type", "retry-after"] as const;

export function isPrivateRpcPath(path: string) {
  return path === privateRpcPrefix || path.startsWith(privateRpcBase);
}

function jsonError(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function resolveUpstreamUrl(apiOrigin: string, requestUrl: URL) {
  if (requestUrl.pathname.includes("%") || !requestUrl.pathname.startsWith(privateRpcBase)) return undefined;
  const upstream = new URL(`${requestUrl.pathname}${requestUrl.search}`, apiOrigin);
  if (upstream.origin !== new URL(apiOrigin).origin || !upstream.pathname.startsWith(privateRpcBase)) {
    return undefined;
  }
  return upstream;
}

function upstreamHeaders(request: Request, authorization: string) {
  const headers: Record<string, string> = { authorization };
  for (const name of ["content-type", "accept"] as const) {
    const value = request.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  return headers;
}

export async function forwardPrivateRpc(target: PrivateRpcTarget, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = sameOrigin(request);
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (origin === undefined || authorization === undefined) {
    return jsonError(privateAccessErrors.unauthorized, 401);
  }
  const upstream = resolveUpstreamUrl(target.apiOrigin, new URL(request.url));
  if (upstream === undefined) return jsonError(privateAccessErrors.unavailable, 404);

  const body = new Uint8Array(await request.arrayBuffer());
  const forwarded = await safeFetch(upstream.href, {
    method: "POST",
    headers: upstreamHeaders(request, authorization),
    ...(body.byteLength === 0 ? {} : { body }),
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: target.deadlineMs,
  });
  if (forwarded.isErr()) {
    return new Response(null, { status: forwarded.error.code === "TIMEOUT" ? 504 : 502 });
  }
  const { status, headers, bytes } = forwarded.value;
  const replyHeaders = new Headers();
  for (const name of copiedResponseHeaders) {
    const value = headers.get(name);
    if (value !== null) replyHeaders.set(name, value);
  }
  const nullBody = bytes.byteLength === 0 || status === 204 || status === 304;
  return new Response(nullBody ? null : new Uint8Array(bytes), { status, headers: replyHeaders });
}
