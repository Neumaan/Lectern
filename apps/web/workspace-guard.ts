import { isPrivateRpcPath } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  BILLING_SIGN_IN_PATH,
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
import { forwardInvoicePdf } from "./invoice-proxy.ts";
import { forwardPrivateRpc } from "./private-rpc.ts";
import { rememberedChoicesRequest } from "./remembered-choices.ts";
import { sessionStatus } from "./session-status.ts";
import type { Visitor } from "./proxy-headers.ts";
import {
  clearWorkspaceSessionCookie,
  endAllSignInSessions,
  endSignInSession,
  startSignInSession,
} from "./sign-in-session.ts";
import { forwardStaffRequest, isStaffForwardPath } from "./staff-proxy.ts";
import { reverifySignInSession } from "./staff-reverify-session.ts";
import { escapeHtml, renderNotFoundResponse } from "./workspace-guard-not-found.ts";
import {
  apiCallDeadlineMs,
  checkStaffConsoleAccess,
  checkWorkspaceSession,
  currentTime,
  probeSession,
  renewForCall,
} from "./workspace-session.ts";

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

/** Request guard for one visitor (with verified client address + proxy secret when both are known). */
type RequestGuard = WorkspaceGuard & { visitor?: Visitor | undefined };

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
const billingPaths = new Set<string>([
  APP_ROUTES.billing,
  APP_ROUTES.billingCredits,
  APP_ROUTES.billingInvoices,
  APP_ROUTES.billingCheckoutReturn,
]);
const workspacePaths = new Set<string>([
  APP_ROUTES.workspace,
  APP_ROUTES.create,
  `${APP_ROUTES.workspace}/`,
  APP_ROUTES.preferences,
  APP_ROUTES.profile,
  APP_ROUTES.security,
  ...billingPaths,
]);
const adminPaths = new Set<string>([ADMIN_PATH, `${ADMIN_PATH}/`, ADMIN_CONFIG_PATH, `${ADMIN_CONFIG_PATH}/`]);
/** CSP for workspace HTML documents (Google avatars + optional public site origin). */
function workspaceContentSecurityPolicy(origin: string | undefined): string {
  const url = origin ? URL.parse(origin) : null;
  const extra =
    url && /^https?:$/u.test(url.protocol) && url.origin !== googleAvatarOrigin ? ` ${url.origin}` : "";
  return `img-src 'self' ${googleAvatarOrigin}${extra}`;
}
/** The public pages the sign-in document serves, each by its path alone. */
const signInPaths = new Set<string>([APP_ROUTES.signIn, APP_ROUTES.signUp, GOOGLE_SIGN_IN_CALLBACK_PATH]);

function assetRequest(path: string, request: Request, development: boolean) {
  if (request.headers.get("accept")?.includes("text/html")) return false;
  return (
    !/\.html(?:\/|$)|%/iu.test(path) && (builtAssets.test(path) || (development && developmentAssets.test(path)))
  );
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
  if (signedIn) return resolveProtectedDocument(guard, request, path);
  return redirect(billingPaths.has(path) ? BILLING_SIGN_IN_PATH : APP_ROUTES.signIn);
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
  if (path.startsWith("/private/billing/invoices/")) {
    return forwardInvoicePdf(apiOrigin, deadlineMs, request);
  }
  if (isStaffForwardPath(path)) return forwardStaffRequest(forward, request);
  if (path === SIGN_OUT_PATH) return endSignInSession(revocation, request);
  if (path === SIGN_OUT_EVERYWHERE_PATH) return endAllSignInSessions(revocation, request);
  return undefined;
}

/** Workspace access check (Fetch API), shared by Vite servers and the Worker. */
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
  const choicesResponse = await rememberedChoicesRequest(guard, request, headers);
  if (choicesResponse !== undefined) return { decision: answer(choicesResponse), headers };
  if (apiResponse !== undefined) return { decision: answer(apiResponse), headers };
  const decision = await navigate(guard, request, path, headers);
  if (decision.kind === "document" && decision.path === `/${shellDocuments.workspace}`) {
    // A no-referrer document sends Origin: null on the sign-out form POST.
    headers.set("referrer-policy", "same-origin");
    headers.set("content-security-policy", workspaceContentSecurityPolicy(guard.publicSiteOrigin));
  }
  return { decision, headers };
}
