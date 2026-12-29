import {
  privateSessionGrantSchema,
  privateSessionReverifyInputSchema,
  privateSessionReverifyPath,
} from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import { safeFetch, type RawResponse } from "@acme/http";
import { visitorHeaders } from "./proxy-headers.ts";
import { rateLimitedReply, readContractJson } from "./session-replies.ts";
import {
  clearClerkSessionCookies,
  sameOrigin,
  workspaceSessionCookieHeader,
  type SessionExchange,
} from "./sign-in-session.ts";

function unavailable() {
  return new Response(null, { status: 503 });
}

function reverifyReply(upstream: RawResponse, request: Request, secure: boolean, warn: SessionExchange["warn"]) {
  const reader = { api: "staff reverification", warn };
  if (upstream.status === 401) return new Response(null, { status: 401 });
  if (upstream.status === 429) return rateLimitedReply(upstream, reader);
  if (upstream.status !== 200) return unavailable();
  const grant = readContractJson(upstream.bytes, privateSessionGrantSchema, reader);
  if (grant === undefined) return unavailable();
  const headers = new Headers({
    "set-cookie": workspaceSessionCookieHeader(grant.token, grant.maxAgeSeconds, secure),
  });
  clearClerkSessionCookies(headers, request, secure);
  return new Response(null, { status: 204, headers });
}

/** Hands the new second-factor proof to the API and installs only the bounded workspace session. */
export async function reverifySignInSession(target: SessionExchange, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = sameOrigin(request);
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  const token = /^Bearer (.+)$/iu.exec(request.headers.get("authorization") ?? "")?.[1];
  const proof = privateSessionReverifyInputSchema.safeParse({ token }, { jitless: true });
  if (origin === undefined || authorization === undefined || !proof.success) {
    return new Response(null, { status: 401 });
  }
  const result = await safeFetch(`${target.apiOrigin}${privateSessionReverifyPath}`, {
    method: "POST",
    headers: { authorization, ...visitorHeaders(target.visitor) },
    json: proof.data,
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: target.exchangeDeadlineMs,
  });
  return result.isOk()
    ? reverifyReply(result.value, request, origin.startsWith("https://"), target.warn)
    : unavailable();
}
