import {
  privateSessionExchangePath,
  privateSessionGrantSchema,
  privateSessionRevokePath,
} from "@acme/api-contract";
import { workspaceCookieAuthorization, workspaceSessionCookie } from "@acme/auth";
import { APP_ROUTES } from "@acme/config";
import { safeFetch } from "@acme/http";

/** Clerk's browser client leaves short-lived, script-readable session cookies, optionally suffixed per instance. */
const clerkBrowserSessionCookie = /^__session(?:_[A-Za-z0-9_-]+)?$/u;

function clerkSessionCookies(cookie: string | null) {
  const names = (cookie ?? "").split(";").map((part) => part.trim().split("=")[0] ?? "");
  return [...new Set(names.filter((name) => clerkBrowserSessionCookie.test(name)))];
}

export function clearWorkspaceSessionCookie(secure: boolean) {
  return `${workspaceSessionCookie}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin === null || (site !== null && site !== "same-origin")) return undefined;
  return URL.parse(origin)?.host === new URL(request.url).host ? origin : undefined;
}

/** Where the session exchange goes, and how long the workspace waits for it. */
export type SessionExchange = { apiOrigin: string; exchangeDeadlineMs: number };

/** Where session revocation goes, and how long the workspace waits for it. */
export type SessionRevocation = {
  apiOrigin: string;
  revokeDeadlineMs: number;
  warn?: (message: string) => void;
};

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

export async function startSignInSession(target: SessionExchange, request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const origin = sameOrigin(request);
  const authorization = request.headers.get("authorization");
  const grant = origin && authorization ? await exchange(target, authorization) : undefined;
  if (origin === undefined || grant === undefined) return new Response(null, { status: 401 });
  const secure = origin.startsWith("https://") ? "; Secure" : "";
  const headers = new Headers();
  headers.append(
    "set-cookie",
    `${workspaceSessionCookie}=${grant.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${grant.maxAgeSeconds}${secure}`,
  );
  for (const name of clerkSessionCookies(request.headers.get("cookie"))) {
    headers.append("set-cookie", `${name}=; Path=/; Max-Age=0${secure}`);
  }
  return new Response(null, { status: 204, headers });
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
  const secure = origin.startsWith("https://");
  const headers = new Headers({ location: APP_ROUTES.signIn });
  headers.append("set-cookie", clearWorkspaceSessionCookie(secure));
  for (const name of clerkSessionCookies(request.headers.get("cookie"))) {
    headers.append("set-cookie", `${name}=; Path=/; Max-Age=0${secure ? "; Secure" : ""}`);
  }
  return new Response(null, { status: 303, headers });
}
