import { privateSessionPath } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  APP_ROUTES,
  GOOGLE_SIGN_IN_CALLBACK_PATH,
  SIGN_IN_SESSION_PATH,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  formatCopy,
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
import type { Connect } from "vite";
import { startSignInSession } from "./sign-in-session.ts";

/** The HTML documents the build emits, by the route that serves them. */
export const shellDocuments = { workspace: "index.html", signIn: "sign-in.html" } as const;

export type WorkspaceGuard = {
  apiOrigin: string;
  development: boolean;
  limits: ConsumerLimits["workspaceAccess"];
  logger: { warn(message: string): void };
  /** The release identity each response names in its release header, when the deployment sets one. */
  release?: string | undefined;
};

const developmentAssets = /^\/(?:@(?:vite|id|fs)\/|@react-refresh$|src\/|node_modules\/)/u;
const builtAssets = /^\/assets\/[^/]+\.(?:css|js|woff2?|svg|png|webp)$/u;
const workspacePaths = new Set([APP_ROUTES.workspace, `${APP_ROUTES.workspace}/`]);

function assetRequest(path: string, request: IncomingMessage, development: boolean) {
  if (request.headers.accept?.includes("text/html")) return false;
  return (
    !/\.html(?:\/|$)|%/iu.test(path) && (builtAssets.test(path) || (development && developmentAssets.test(path)))
  );
}

async function hasWorkspaceSession({ apiOrigin, limits }: WorkspaceGuard, cookies: string | undefined) {
  const authorization = workspaceCookieAuthorization(cookies);
  if (authorization === undefined) return false;
  const session = await safeFetch(`${apiOrigin}${privateSessionPath}`, {
    headers: { authorization },
    empty: true,
    maxAttempts: 1,
    deadlineMs: limits.checkDeadlineMs,
  });
  return session.isOk();
}

type Next = Connect.NextFunction;

function serveDocument(request: IncomingMessage, document: string, next: Next) {
  request.url = document;
  next();
}

function rejectedMethod(request: IncomingMessage, response: ServerResponse) {
  if (request.method === "GET" || request.method === "HEAD") return false;
  response.statusCode = 405;
  response.setHeader("allow", "GET, HEAD");
  response.end();
  return true;
}

async function navigate(
  { guard, path, signedIn }: { guard: WorkspaceGuard; path: string; signedIn: boolean },
  request: IncomingMessage,
  response: ServerResponse,
  next: Next,
) {
  if (path === APP_ROUTES.signIn || path === GOOGLE_SIGN_IN_CALLBACK_PATH) {
    if (signedIn) redirect(response, APP_ROUTES.workspace);
    else serveDocument(request, `/${shellDocuments.signIn}`, next);
    return;
  }
  if (!signedIn) return redirect(response, APP_ROUTES.signIn);
  if (workspacePaths.has(path)) return serveDocument(request, `/${shellDocuments.workspace}`, next);
  sendNotFound(request, response, await notFoundPage(guard));
}

export function guardWorkspace(guard: WorkspaceGuard): Connect.NextHandleFunction {
  return handleNavigation(async (request, response, next) => {
    if (guard.release !== undefined) response.setHeader(releaseIdentityHeader, guard.release);
    const path = URL.parse(request.url ?? "", "http://localhost")?.pathname;
    if (path === undefined || assetRequest(path, request, guard.development)) return next();
    response.setHeader("cache-control", "no-store");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-robots-tag", "noindex, nofollow");
    if (path === SIGN_IN_SESSION_PATH) {
      const target = { apiOrigin: guard.apiOrigin, exchangeDeadlineMs: guard.limits.exchangeDeadlineMs };
      return startSignInSession(target, request, response);
    }
    if (rejectedMethod(request, response)) return;
    const signedIn = await hasWorkspaceSession(guard, request.headers.cookie);
    await navigate({ guard, path, signedIn }, request, response, next);
  });
}

function redirect(response: ServerResponse, location: string) {
  response.statusCode = 302;
  response.setHeader("location", location);
  response.end();
}

function handleNavigation(
  navigate: (request: IncomingMessage, response: ServerResponse, next: Connect.NextFunction) => Promise<void>,
): Connect.NextHandleFunction {
  async function handle(request: IncomingMessage, response: ServerResponse, next: Connect.NextFunction) {
    try {
      await navigate(request, response, next);
    } catch (error) {
      next(error);
    }
  }
  return (request, response, next) => {
    void handle(request, response, next);
  };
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

function sendNotFound(
  request: IncomingMessage,
  response: ServerResponse,
  page: Awaited<ReturnType<typeof notFoundPage>>,
) {
  const heading = escapeHtml(page.heading);
  response.statusCode = 404;
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.end(
    request.method === "HEAD"
      ? undefined
      : `<!doctype html><html lang="${escapeHtml(page.locale)}" dir="${page.direction}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(page.title)}</title><main><h1>${heading}</h1><a href="${APP_ROUTES.workspace}">${escapeHtml(page.backLabel)}</a></main></html>`,
  );
}
