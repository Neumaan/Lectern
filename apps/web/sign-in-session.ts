import {
  privateSessionExchangePath,
  privateSessionGrantSchema,
  privateSessionRenewFailureHeader,
  privateSessionRenewFailureSchema,
  privateSessionRenewGrantSchema,
  privateSessionRenewPath,
  privateSessionRevokeAllPath,
  privateSessionRevokePath,
  type PrivateSessionRenewFailure,
} from "@acme/api-contract";
import { workspaceCookieAuthorization, workspaceSessionCookie } from "@acme/auth";
import { APP_ROUTES, THEME_COOKIE_NAME } from "@acme/config";
import { safeFetch } from "@acme/http";
import { visitorHeaders, type Visitor } from "./proxy-headers.ts";
import { rateLimitedReply, readContractJson, type Reporter } from "./session-replies.ts";

/** Clerk's browser client leaves short-lived, script-readable session cookies, optionally suffixed per instance. */
const clerkBrowserSessionCookie = /^__session(?:_[A-Za-z0-9_-]+)?$/u;

function cookieNames(request: Request) {
  const parts = (request.headers.get("cookie") ?? "").split(";");
  return new Set(parts.map((part) => part.trim().split("=")[0] ?? ""));
}

function expireBrowserCookie(headers: Headers, name: string, secure: boolean) {
  headers.append("set-cookie", `${name}=; Path=/; Max-Age=0${secure ? "; Secure" : ""}`);
}

/** Removes short-lived provider session cookies after a workspace session handoff. */
export function clearClerkSessionCookies(headers: Headers, request: Request, secure: boolean) {
  for (const name of cookieNames(request)) {
    if (clerkBrowserSessionCookie.test(name)) expireBrowserCookie(headers, name, secure);
  }
}

/** Removes the theme mirror when the account behind the browser changes, so no account inherits another's theme. */
function clearThemeCookie(headers: Headers, request: Request, secure: boolean) {
  if (cookieNames(request).has(THEME_COOKIE_NAME)) expireBrowserCookie(headers, THEME_COOKIE_NAME, secure);
}

export function workspaceSessionCookieHeader(token: string, maxAgeSeconds: number, secure: boolean) {
  return `${workspaceSessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? "; Secure" : ""}`;
}

export function clearWorkspaceSessionCookie(secure: boolean) {
  return workspaceSessionCookieHeader("", 0, secure);
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin === null || (site !== null && site !== "same-origin")) return undefined;
  return URL.parse(origin)?.host === new URL(request.url).host ? origin : undefined;
}

/** What every call that issues a session needs besides its deadline. */
type SessionIssuer = { apiOrigin: string; visitor?: Visitor | undefined; warn: Reporter };

/** Where the session exchange goes, and how long the workspace waits for it. */
export type SessionExchange = SessionIssuer & { exchangeDeadlineMs: number };

/** Where session renewal goes, and how long the workspace waits for it. */
export type SessionRenewal = SessionIssuer & { renewDeadlineMs: number };

export type RenewOutcome =
  | { kind: "renewed"; grant: { token: string; expiresAt: string; maxAgeSeconds: number } }
  | { kind: "rejected"; reason?: PrivateSessionRenewFailure }
  | { kind: "unavailable" };

function parseRenewFailureReason(headers: Headers): PrivateSessionRenewFailure | undefined {
  const raw = headers.get(privateSessionRenewFailureHeader);
  if (raw === null) return undefined;
  const parsed = privateSessionRenewFailureSchema.safeParse(raw, { jitless: true });
  return parsed.success ? parsed.data : undefined;
}

export async function renewWorkspaceSession(
  { apiOrigin, renewDeadlineMs, visitor, warn }: SessionRenewal,
  authorization: string,
): Promise<RenewOutcome> {
  const response = await safeFetch(`${apiOrigin}${privateSessionRenewPath}`, {
    method: "POST",
    headers: { authorization, ...visitorHeaders(visitor) },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: renewDeadlineMs,
  });
  if (response.isErr()) return { kind: "unavailable" };
  const { status, headers, bytes } = response.value;
  if (status === 401) {
    const reason = parseRenewFailureReason(headers);
    return reason === undefined ? { kind: "rejected" } : { kind: "rejected", reason };
  }
  if (status < 200 || status >= 300) return { kind: "unavailable" };
  const grant = readContractJson(bytes, privateSessionRenewGrantSchema, { api: "session renewal", warn });
  return grant === undefined ? { kind: "unavailable" } : { kind: "renewed", grant };
}

/** Where session revocation goes, and how long the workspace waits for it. */
export type SessionRevocation = {
  apiOrigin: string;
  revokeDeadlineMs: number;
  warn?: (message: string) => void;
};

type SessionGrant = { token: string; maxAgeSeconds: number };

function sessionStartedReply(grant: SessionGrant, request: Request, secure: boolean) {
  const headers = new Headers();
  headers.append("set-cookie", workspaceSessionCookieHeader(grant.token, grant.maxAgeSeconds, secure));
  clearClerkSessionCookies(headers, request, secure);
  clearThemeCookie(headers, request, secure);
  return new Response(null, { status: 204, headers });
}

/**
 * Hands the verified browser session to the API and installs the workspace session it grants. A refusal answers
 * 401, a rate limit passes through as 429 with its wait, and an outage answers 503.
 */
export async function startSignInSession(target: SessionExchange, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = sameOrigin(request);
  const authorization = request.headers.get("authorization");
  if (origin === undefined || authorization === null) return new Response(null, { status: 401 });
  const exchanged = await safeFetch(`${target.apiOrigin}${privateSessionExchangePath}`, {
    method: "POST",
    headers: { authorization, ...visitorHeaders(target.visitor) },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: target.exchangeDeadlineMs,
  });
  if (exchanged.isErr()) {
    target.warn(`Workspace sign-in could not exchange the session (${exchanged.error.code}).`);
    return new Response(null, { status: 503 });
  }
  const reader = { api: "session exchange", warn: target.warn };
  const { status, bytes } = exchanged.value;
  if (status === 401) return new Response(null, { status: 401 });
  if (status === 429) return rateLimitedReply(exchanged.value, reader);
  if (status !== 200) {
    target.warn(`Workspace sign-in could not exchange the session (status ${status}).`);
    return new Response(null, { status: 503 });
  }
  const grant = readContractJson(bytes, privateSessionGrantSchema, reader);
  return grant === undefined
    ? new Response(null, { status: 503 })
    : sessionStartedReply(grant, request, origin.startsWith("https://"));
}

function clearedSessionHeaders(request: Request, origin: string, location?: string): Headers {
  const secure = origin.startsWith("https://");
  const headers = new Headers(location === undefined ? undefined : { location });
  headers.append("set-cookie", clearWorkspaceSessionCookie(secure));
  clearClerkSessionCookies(headers, request, secure);
  clearThemeCookie(headers, request, secure);
  return headers;
}

export function workspaceRequestCredentials(request: Request) {
  const origin = sameOrigin(request);
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  return { origin, authorization };
}

export async function endAllSignInSessions(target: SessionRevocation, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const { origin, authorization } = workspaceRequestCredentials(request);
  if (origin === undefined || authorization === undefined) return new Response(null, { status: 401 });
  const revoked = await safeFetch(`${target.apiOrigin}${privateSessionRevokeAllPath}`, {
    method: "POST",
    headers: { authorization },
    empty: true,
    maxAttempts: 1,
    deadlineMs: target.revokeDeadlineMs,
  });
  if (revoked.isErr()) {
    target.warn?.(`Workspace sign-out-everywhere could not revoke sessions (${revoked.error.code}).`);
    const status = revoked.error.code === "UPSTREAM_ERROR" && revoked.error.status === 401 ? 401 : 503;
    return new Response(null, { status });
  }
  return new Response(null, { status: 204, headers: clearedSessionHeaders(request, origin) });
}

export async function endSignInSession(target: SessionRevocation, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = sameOrigin(request);
  if (origin === undefined) return new Response(null, { status: 401 });
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (authorization !== undefined) {
    const revoked = await safeFetch(`${target.apiOrigin}${privateSessionRevokePath}`, {
      method: "POST",
      headers: { authorization },
      empty: true,
      maxAttempts: 1,
      deadlineMs: target.revokeDeadlineMs,
    });
    if (revoked.isErr() && !(revoked.error.code === "UPSTREAM_ERROR" && revoked.error.status === 401)) {
      target.warn?.(`Workspace sign-out could not revoke the session (${revoked.error.code}).`);
    }
  }
  return new Response(null, { status: 303, headers: clearedSessionHeaders(request, origin, APP_ROUTES.signIn) });
}
