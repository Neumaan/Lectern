import { privateSessionPath, serviceErrorPayloadSchema } from "@acme/api-contract";
import { workspaceCookieAuthorization, workspaceSessionTiming } from "@acme/auth";
import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  CONFIG_HISTORY_PATH,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SIGN_IN_SESSION_PATH,
  SIGN_OUT_EVERYWHERE_PATH,
  SIGN_OUT_PATH,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
  googleAvatarOrigin,
  publicBrandingPath,
  publicBrandingSchema,
  publicContentPath,
  publicContentSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
  releaseIdentityHeader,
  type ConsumerLimits,
} from "@acme/config";
import { safeFetch, type HttpError } from "@acme/http";
import { forwardPrivateRpc, isPrivateRpcPath } from "./private-rpc.ts";
import {
  clearWorkspaceSessionCookie,
  endAllSignInSessions,
  endSignInSession,
  renewWorkspaceSession,
  startSignInSession,
  workspaceSessionCookieHeader,
} from "./sign-in-session.ts";
import { forwardStaffRequest, isStaffForwardPath } from "./staff-proxy.ts";

/** The HTML documents the build emits, by the route that serves them. */
export const shellDocuments = { workspace: "index.html", signIn: "sign-in.html" } as const;

export type WorkspaceGuard = {
  apiOrigin: string;
  development: boolean;
  limits: ConsumerLimits["workspaceAccess"];
  logger: { warn(message: string): void };
  /** The release identity each response names in its release header, when the deployment sets one. */
  release?: string | undefined;
  /** Clock used to decide when a workspace session nears expiry. */
  now?: () => Date;
};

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
export const workspaceContentSecurityPolicy = `img-src 'self' ${googleAvatarOrigin}`;
/** The public pages the sign-in document serves, each by its path alone. */
const signInPaths = new Set<string>([APP_ROUTES.signIn, APP_ROUTES.signUp, GOOGLE_SIGN_IN_CALLBACK_PATH]);

function assetRequest(path: string, request: Request, development: boolean) {
  if (request.headers.get("accept")?.includes("text/html")) return false;
  return (
    !/\.html(?:\/|$)|%/iu.test(path) && (builtAssets.test(path) || (development && developmentAssets.test(path)))
  );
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
  { apiOrigin, limits }: WorkspaceGuard,
  cookies: string | null,
): Promise<"allowed" | "signed-out" | "unavailable"> {
  const authorization = workspaceCookieAuthorization(cookies ?? undefined);
  if (authorization === undefined) return "signed-out";
  const result = await safeFetch(`${apiOrigin}${CONFIG_HISTORY_PATH}`, {
    headers: { authorization },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs: limits.checkDeadlineMs,
  });
  if (result.isErr()) return "unavailable";
  if (result.value.status === 200) return "allowed";
  if (result.value.status === 401) return "signed-out";
  if (result.value.status === 403) {
    try {
      const text = new TextDecoder().decode(result.value.bytes);
      const parsed = serviceErrorPayloadSchema.safeParse(JSON.parse(text), { jitless: true });
      if (parsed.success && parsed.data.code === "REVERIFICATION_REQUIRED") return "allowed";
    } catch {
      return "unavailable";
    }
  }
  return "unavailable";
}

async function attemptRenewal(
  { apiOrigin, limits }: WorkspaceGuard,
  authorization: string,
  secure: boolean,
  headers: Headers,
): Promise<SessionStatus> {
  const renewed = await renewWorkspaceSession(
    { apiOrigin, renewDeadlineMs: limits.exchangeDeadlineMs },
    authorization,
  );
  if (renewed.kind === "renewed") {
    headers.append(
      "set-cookie",
      workspaceSessionCookieHeader(renewed.grant.token, renewed.grant.maxAgeSeconds, secure),
    );
    return "active";
  }
  return renewed.kind;
}

async function checkWorkspaceSession(
  guard: WorkspaceGuard,
  cookies: string | null,
  secure: boolean,
  headers: Headers,
): Promise<SessionStatus> {
  const authorization = workspaceCookieAuthorization(cookies ?? undefined);
  if (authorization === undefined) return "missing";
  const nowMs = (guard.now ?? (() => new Date()))().getTime();
  const timing = workspaceSessionTiming(authorization, nowMs);
  if (timing !== undefined && timing.remainingSeconds < timing.lifetimeSeconds / 2) {
    const renewed = await attemptRenewal(guard, authorization, secure, headers);
    if (renewed === "active" || renewed === "unavailable") return renewed;
    // A non-expired token refused by renewal may be a staff session, which never renews.
    return timing.remainingSeconds > 0 ? probeSession(guard, authorization) : "rejected";
  }
  const status = await probeSession(guard, authorization);
  return status === "rejected" ? attemptRenewal(guard, authorization, secure, headers) : status;
}

const answer = (response: Response): GuardDecision => ({ kind: "response", response });
const serveDocument = (document: string): GuardDecision => ({ kind: "document", path: `/${document}` });
const redirect = (location: string) => answer(new Response(null, { status: 302, headers: { location } }));

async function navigate(
  guard: WorkspaceGuard,
  request: Request,
  path: string,
  headers: Headers,
): Promise<GuardDecision> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return answer(new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }));
  }
  const secure = new URL(request.url).protocol === "https:";
  const session = await checkWorkspaceSession(guard, request.headers.get("cookie"), secure, headers);
  if (session === "rejected") {
    headers.append("set-cookie", clearWorkspaceSessionCookie(secure));
  }
  const signedIn = session === "active";
  if (signInPaths.has(path)) {
    return signedIn ? redirect(APP_ROUTES.workspace) : serveDocument(shellDocuments.signIn);
  }
  if (!signedIn) return redirect(APP_ROUTES.signIn);
  if (workspacePaths.has(path)) return serveDocument(shellDocuments.workspace);
  if (adminPaths.has(path)) {
    const access = await checkStaffConsoleAccess(guard, request.headers.get("cookie"));
    if (access === "allowed") return serveDocument(shellDocuments.workspace);
    if (access === "signed-out") return redirect(APP_ROUTES.signIn);
  }
  return answer(notFound(request, await notFoundPage(guard)));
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

/** The workspace access check, in the Fetch API so that the Vite servers and the Worker share it. */
export async function guardRequest(guard: WorkspaceGuard, request: Request): Promise<GuardResult> {
  const path = new URL(request.url).pathname;
  if (assetRequest(path, request, guard.development))
    return { decision: { kind: "asset" }, headers: guardHeaders(guard, true) };
  const headers = guardHeaders(guard);
  if (path === SIGN_IN_SESSION_PATH) {
    const target = { apiOrigin: guard.apiOrigin, exchangeDeadlineMs: guard.limits.exchangeDeadlineMs };
    return { decision: answer(await startSignInSession(target, request)), headers };
  }
  if (isPrivateRpcPath(path)) {
    const target = { apiOrigin: guard.apiOrigin, deadlineMs: guard.limits.exchangeDeadlineMs };
    return { decision: answer(await forwardPrivateRpc(target, request)), headers };
  }
  if (isStaffForwardPath(path)) {
    const target = { apiOrigin: guard.apiOrigin, deadlineMs: guard.limits.exchangeDeadlineMs };
    return { decision: answer(await forwardStaffRequest(target, request)), headers };
  }
  if (path === SIGN_OUT_PATH) {
    const target = {
      apiOrigin: guard.apiOrigin,
      revokeDeadlineMs: guard.limits.exchangeDeadlineMs,
      warn: (message: string) => guard.logger.warn(message),
    };
    return { decision: answer(await endSignInSession(target, request)), headers };
  }
  if (path === SIGN_OUT_EVERYWHERE_PATH) {
    const target = {
      apiOrigin: guard.apiOrigin,
      revokeDeadlineMs: guard.limits.exchangeDeadlineMs,
      warn: (message: string) => guard.logger.warn(message),
    };
    return { decision: answer(await endAllSignInSessions(target, request)), headers };
  }
  const decision = await navigate(guard, request, path, headers);
  if (decision.kind === "document" && decision.path === `/${shellDocuments.workspace}`) {
    headers.set("content-security-policy", workspaceContentSecurityPolicy);
  }
  return { decision, headers };
}

function fallback<T>(guard: WorkspaceGuard, what: string, error: HttpError, value: T) {
  guard.logger.warn(
    `Workspace not-found page uses the default ${what}: the published ${what} is unavailable (${error.code}).`,
  );
  return value;
}

/**
 * Reads the published copy, locale and app name the workspace shell uses. A 404 is served only after the
 * navigation's session check passed, so these reads reuse that check's `checkDeadlineMs` budget rather than a
 * limit of their own: the whole navigation stays within one session-check deadline per read.
 */
async function notFoundPage(guard: WorkspaceGuard) {
  const budget = { maxAttempts: 1, deadlineMs: guard.limits.checkDeadlineMs } as const;
  const [content, localization, branding] = await Promise.all([
    safeFetch(`${guard.apiOrigin}${publicContentPath}`, { ...budget, schema: publicContentSchema }),
    safeFetch(`${guard.apiOrigin}${publicLocalizationPath}`, { ...budget, schema: publicLocalizationSchema }),
    safeFetch(`${guard.apiOrigin}${publicBrandingPath}`, { ...budget, schema: publicBrandingSchema }),
  ]);
  const { copy } = content.isOk()
    ? content.value
    : fallback(guard, "content", content.error, defaultPublicContent);
  const { locale, direction } = localization.isOk()
    ? localization.value
    : fallback(guard, "localization", localization.error, defaultLocalization);
  const { appName } = branding.isOk()
    ? branding.value
    : fallback(guard, "branding", branding.error, { appName: defaultProductSettings.appName });
  return {
    locale,
    direction,
    title: formatCopy(copy.titleTemplate, { heading: copy.notFoundHeading, appName }),
    heading: copy.notFoundHeading,
    backLabel: copy.backToWorkspaceLabel,
  };
}

const htmlEntities: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escapeHtml(text: string) {
  return text.replace(/[&<>"]/gu, (character) => htmlEntities[character] ?? character);
}

function notFound(request: Request, page: Awaited<ReturnType<typeof notFoundPage>>) {
  const heading = escapeHtml(page.heading);
  const body =
    request.method === "HEAD"
      ? null
      : `<!doctype html><html lang="${escapeHtml(page.locale)}" dir="${page.direction}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(page.title)}</title><main><h1>${heading}</h1><a href="${APP_ROUTES.workspace}">${escapeHtml(page.backLabel)}</a></main></html>`;
  return new Response(body, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}
