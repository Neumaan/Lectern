import { privateSessionExchangePath, privateSessionGrantSchema } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { safeFetch } from "@acme/http";
import type { IncomingMessage, ServerResponse } from "node:http";

/** Clerk's browser client leaves short-lived, script-readable session cookies, optionally suffixed per instance. */
const clerkBrowserSessionCookie = /^__session(?:_[A-Za-z0-9_-]+)?$/u;

function clerkSessionCookies(cookie: string | undefined) {
  const names = (cookie ?? "").split(";").map((part) => part.trim().split("=")[0] ?? "");
  return [...new Set(names.filter((name) => clerkBrowserSessionCookie.test(name)))];
}

function sameOrigin(request: IncomingMessage) {
  const origin = request.headers.origin;
  const site = request.headers["sec-fetch-site"];
  if (typeof origin !== "string" || (site !== undefined && site !== "same-origin")) return undefined;
  return URL.parse(origin)?.host === request.headers.host ? origin : undefined;
}

/** Where the session exchange goes, and how long the workspace waits for it. */
export type SessionExchange = { apiOrigin: string; exchangeDeadlineMs: number };

async function exchange({ apiOrigin, exchangeDeadlineMs }: SessionExchange, authorization: string) {
  const grant = await safeFetch(`${apiOrigin}${privateSessionExchangePath}`, {
    method: "POST",
    headers: { authorization },
    schema: privateSessionGrantSchema,
    maxAttempts: 1,
    deadlineMs: exchangeDeadlineMs,
  });
  return grant.isOk() ? grant.value : undefined;
}

export async function startSignInSession(
  target: SessionExchange,
  request: IncomingMessage,
  response: ServerResponse,
) {
  if (request.method !== "POST") {
    response.statusCode = 405;
    response.setHeader("allow", "POST");
    response.end();
    return;
  }
  const origin = sameOrigin(request);
  const authorization = request.headers.authorization;
  const grant = origin && authorization ? await exchange(target, authorization) : undefined;
  if (origin === undefined || grant === undefined) {
    response.statusCode = 401;
    response.end();
    return;
  }
  const secure = origin.startsWith("https://") ? "; Secure" : "";
  response.statusCode = 204;
  response.setHeader("set-cookie", [
    `${workspaceSessionCookie}=${grant.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${grant.maxAgeSeconds}${secure}`,
    ...clerkSessionCookies(request.headers.cookie).map((name) => `${name}=; Path=/; Max-Age=0${secure}`),
  ]);
  response.end();
}
