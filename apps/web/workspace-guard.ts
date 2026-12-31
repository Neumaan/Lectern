import { isPrivateRpcPath, privateSessionPath, staffConsoleAccessPath } from "@acme/api-contract";
import { workspaceCookieAuthorization, workspaceSessionTiming } from "@acme/auth";
import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SESSION_STATUS_PATH,
  SIGN_IN_SESSION_PATH,
  SIGN_IN_SESSION_REVERIFY_PATH,
  SIGN_OUT_EVERYWHERE_PATH,
  SIGN_OUT_PATH,
  googleAvatarOrigin,
  releaseIdentityHeader,
  type ConsumerLimits,
} from "@acme/config";
import { safeFetch } from "@acme/http";
import { forwardPrivateRpc } from "./private-rpc.ts";
import { sessionStatus } from "./session-status.ts";
import type { Visitor } from "./proxy-headers.ts";
import {
  clearWorkspaceSessionCookie,
  endAllSignInSessions,
  endSignInSession,
  renewWorkspaceSession,
  startSignInSession,
  workspaceSessionCookieHeader,
} from "./sign-in-session.ts";
import { forwardStaffRequest, isStaffForwardPath } from "./staff-proxy.ts";
import { reverifySignInSession } from "./staff-reverify-session.ts";
import { escapeHtml, renderNotFoundResponse } from "./workspace-guard-not-found.ts";

export { escapeHtml };

/** The HTML documents the build emits, by the route that serves them. */
export const shellDocuments = { workspace: "index.html", signIn: "sign-in.html" } as const;

export type WorkspaceGuard = {
  publicSiteOrigin?: string;
  apiOrigin: string;
  development: boolean;
  limits: ConsumerLimits["workspaceAccess"];
  logger: { warn(message: string): void };
  /** The release identity each response names in its release header, when the deployment sets one. */
  release?: string | undefined;
  /** Clock used to decide when a workspace session nears expiry. */
  now?: () => Date;
  /** Proves to the API that this server reports the visitor's address. Unset, the API sees only this server. */
  proxySecret?: string | undefined;
};

/** The guard for one request, with the visitor who sent it when both the address and the secret are known. */
type RequestGuard = WorkspaceGuard & { visitor?: Visitor | undefined };

const currentTime = (guard: WorkspaceGuard) => (guard.now ?? (() => new Date()))();

/**
 * What the access check decided for one request. The Vite servers and the Worker each serve an `asset` or a
 * shell `document` from their own build output, and send a `response` as it is.
 */
type GuardDecision =
  | { kind: "asset" }
  | { kind: "document"; path: string }
  | { kind: "response"; response: Response };

/** A decision, and the headers to add to whatever answers the request. */
export type GuardResult = { decision: GuardDecision; headers: Headers };

const developmentAssets = /^\/(?:@(?:vite|id|fs)\/|@react-refresh$|src\/|node_modules\/)/u;
const builtAssets = /^\/assets\/[^/]+\.(?:css|js|woff2?|svg|png|webp)$/u;
const workspacePaths = new Set<string>([
  APP_ROUTES.workspace,
  `${APP_ROUTES.workspace}/`,
  APP_ROUTES.preferences,
  APP_ROUTES.profile,
  APP_ROUTES.security,
]);
const adminPaths = new Set<string>([ADMIN_PATH, `${ADMIN_PATH}/`, ADMIN_CONFIG_PATH, `${ADMIN_CONFIG_PATH}/`]);
/** The Content-Security-Policy applied to workspace HTML documents, allowing only Google's avatar host for images. */
const workspaceContentSecurityPolicy = `img-src 'self' ${googleAvatarOrigin}`;
/** The public pages the sign-in document serves, each by its path alone. */
const signInPaths = new Set<string>([APP_ROUTES.signIn, APP_ROUTES.signUp, GOOGLE_SIGN_IN_CALLBACK_PATH]);

function assetRequest(path: string, request: Request, development: boolean) {
  if (request.headers.get("accept")?.includes("text/html")) return false;
  return (
    !/\.html(?:\/|$)|%/iu.test(path) && (builtAssets.test(path) || (development && developmentAssets.test(path)))
  );
}

/** Deadline budget shared by non-exchange workspace server API calls (renewal, revocation, RPC, staff proxy). */
function apiCallDeadlineMs(limits: ConsumerLimits["workspaceAccess"]): number {
  return limits.exchangeDeadlineMs;
}

type SessionStatus = "missing" | "active" | "rejected" | "unavailable";

async function probeSession({ apiOrigin, limits }: WorkspaceGuard, authorization: string): Promise<SessionStatus> {
  const session = await safeFetch(`${apiOrigin}${privateSessionPath}`, {
    headers: { authorization },
    empty: true,
    maxAttempts: 1,
    deadlineMs: limits.checkDeadlineMs,
  });
  if (session.isOk()) return "active";
  return session.error.code === "UPSTREAM_ERROR" && session.error.status === 401 ? "rejected" : "unavailable";
}

async function checkStaffConsoleAccess(
  guard: WorkspaceGuard,
  cookies: string | null,
): Promise<"allowed" | "signed-out" | "unavailable"> {
  const authorization = workspaceCookieAuthorization(cookies ?? undefined);
  if (authorization === undefined) return "signed-out";
  const result = await safeFetch(`${guard.apiOrigin}${staffConsoleAccessPath}`, {
    headers: { authorization },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: guard.limits.checkDeadlineMs,
  });
  if (result.isErr()) return "unavailable";
  if (result.value.status === 204) return "allowed";
  if (result.value.status === 401) return "signed-out";
  return "unavailable";
}

type RenewalResult = { status: SessionStatus; maxAgeReached?: true };

function renewSession({ apiOrigin, limits, visitor, logger }: RequestGuard, authorization: string) {
  const renewal = { apiOrigin, renewDeadlineMs: apiCallDeadlineMs(limits), visitor };
  return renewWorkspaceSession({ ...renewal, warn: (message) => logger.warn(message) }, authorization);
}

async function attemptRenewal(
  guard: RequestGuard,
  authorization: string,
  secure: boolean,
  headers: Headers,
): Promise<RenewalResult> {
  const renewed = await renewSession(guard, authorization);
  if (renewed.kind === "renewed") {
    headers.append(
      "set-cookie",
      workspaceSessionCookieHeader(renewed.grant.token, renewed.grant.maxAgeSeconds, secure),
    );
    return { status: "active" };
  }
  if (renewed.kind === "rejected" && renewed.reason === "max_age_reached") {
    return { status: "rejected", maxAgeReached: true };
  }
  return { status: renewed.kind };
}

async function resolveRenewalStatus(
  guard: RequestGuard,
  authorization: string,
  remainingSeconds: number,
  options: { secure: boolean; headers: Headers },
): Promise<SessionStatus> {
  const renewed = await attemptRenewal(guard, authorization, options.secure, options.headers);
  if (renewed.status === "active" || renewed.maxAgeReached) return renewed.status;
  // A live token still signs in while renewal is down, and a refusal may name a staff session, which never renews.
  return remainingSeconds > 0 ? probeSession(guard, authorization) : renewed.status;
}

async function checkWorkspaceSession(
  guard: RequestGuard,
  cookies: string | null,
  secure: boolean,
  headers: Headers,
): Promise<SessionStatus> {
  const authorization = workspaceCookieAuthorization(cookies ?? undefined);
  if (authorization === undefined) return "missing";
  const timing = workspaceSessionTiming(authorization, currentTime(guard).getTime());
  if (timing !== undefined && timing.remainingSeconds < timing.lifetimeSeconds / 2) {
    return resolveRenewalStatus(guard, authorization, timing.remainingSeconds, { secure, headers });
  }
  const status = await probeSession(guard, authorization);
  return status === "rejected" ? (await attemptRenewal(guard, authorization, secure, headers)).status : status;
}

const answer = (response: Response): GuardDecision => ({ kind: "response", response });
const serveDocument = (document: string): GuardDecision => ({ kind: "document", path: `/${document}` });
const redirect = (location: string) => answer(new Response(null, { status: 302, headers: { location } }));

async function resolveProtectedDocument(guard: WorkspaceGuard, request: Request, path: string) {
  if (workspacePaths.has(path)) return serveDocument(shellDocuments.workspace);
  if (adminPaths.has(path)) {
    const access = await checkStaffConsoleAccess(guard, request.headers.get("cookie"));
    if (access === "allowed") return serveDocument(shellDocuments.workspace);
    if (access === "signed-out") return redirect(APP_ROUTES.signIn);
  }
  return answer(
    await renderNotFoundResponse(
      {
        apiOrigin: guard.apiOrigin,
        checkDeadlineMs: guard.limits.checkDeadlineMs,
        warn: (message) => guard.logger.warn(message),
      },
      request,
    ),
  );
}

async function navigate(guard: RequestGuard, request: Request, path: string, headers: Headers) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return answer(new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }));
  }
  const secure = new URL(request.url).protocol === "https:";
  const session = await checkWorkspaceSession(guard, request.headers.get("cookie"), secure, headers);
  if (session === "rejected") headers.append("set-cookie", clearWorkspaceSessionCookie(secure));
  const signedIn = session === "active";
  if (signInPaths.has(path)) {
    return signedIn ? redirect(APP_ROUTES.workspace) : serveDocument(shellDocuments.signIn);
  }
  return signedIn ? resolveProtectedDocument(guard, request, path) : redirect(APP_ROUTES.signIn);
}

/** The headers the guard adds to its answers. A pass to the assets carries only the release identity. */
export function guardHeaders(guard: WorkspaceGuard, asset = false) {
  const headers = new Headers();
  if (guard.release !== undefined) headers.set(releaseIdentityHeader, guard.release);
  if (asset) return headers;
  headers.set("cache-control", "no-store");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-robots-tag", "noindex, nofollow");
  return headers;
}

/** Renews an expired session for a call that is already under way. */
async function renewForCall(guard: RequestGuard, authorization: string, secure: boolean) {
  const renewed = await renewSession(guard, authorization);
  if (renewed.kind !== "renewed") return undefined;
  const { token, maxAgeSeconds } = renewed.grant;
  return {
    authorization: `Bearer ${token}`,
    cookie: workspaceSessionCookieHeader(token, maxAgeSeconds, secure),
  };
}

async function routeApiRequest(
  guard: RequestGuard,
  request: Request,
  path: string,
): Promise<Response | undefined> {
  const { apiOrigin, limits, visitor } = guard;
  const deadlineMs = apiCallDeadlineMs(limits);
  const warn = (message: string) => guard.logger.warn(message);
  const exchange = { apiOrigin, exchangeDeadlineMs: deadlineMs, visitor, warn };
  const revocation = { apiOrigin, revokeDeadlineMs: deadlineMs, warn };
  const forward = { apiOrigin, deadlineMs, maxRequestBytes: limits.maxRequestBytes };
  if (path === SIGN_IN_SESSION_PATH) return startSignInSession(exchange, request);
  if (path === SIGN_IN_SESSION_REVERIFY_PATH) return reverifySignInSession(exchange, request);
  if (isPrivateRpcPath(path)) {
    const renew = (authorization: string, secure: boolean) => renewForCall(guard, authorization, secure);
    return forwardPrivateRpc({ ...forward, now: () => currentTime(guard), renew }, request);
  }
  if (isStaffForwardPath(path)) return forwardStaffRequest(forward, request);
  if (path === SIGN_OUT_PATH) return endSignInSession(revocation, request);
  if (path === SIGN_OUT_EVERYWHERE_PATH) return endAllSignInSessions(revocation, request);
  return undefined;
}

/**
 * The workspace access check, in the Fetch API so that the Vite servers and the Worker share it. Each passes the
 * address its own platform reports for the visitor, never one the request claims.
 */
export async function guardRequest(
  workspaceGuard: WorkspaceGuard,
  request: Request,
  clientAddress?: string,
): Promise<GuardResult> {
  const { proxySecret } = workspaceGuard;
  const known = clientAddress !== undefined && proxySecret !== undefined;
  const guard: RequestGuard = {
    ...workspaceGuard,
    visitor: known ? { address: clientAddress, proxySecret } : undefined,
  };
  const path = new URL(request.url).pathname;
  if (assetRequest(path, request, guard.development)) {
    return { decision: { kind: "asset" }, headers: guardHeaders(guard, true) };
  }
  const headers = guardHeaders(guard);
  if (path === SESSION_STATUS_PATH) {
    const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
    const check = async () =>
      authorization !== undefined && (await probeSession(guard, authorization)) === "active";
    return { decision: answer(await sessionStatus(guard.publicSiteOrigin, request, check)), headers };
  }
  const apiResponse = await routeApiRequest(guard, request, path);
  if (apiResponse !== undefined) return { decision: answer(apiResponse), headers };
  const decision = await navigate(guard, request, path, headers);
  if (decision.kind === "document" && decision.path === `/${shellDocuments.workspace}`) {
    // A no-referrer document sends Origin: null on the sign-out form POST.
    headers.set("referrer-policy", "same-origin");
    headers.set("content-security-policy", workspaceContentSecurityPolicy);
  }
  return { decision, headers };
}
