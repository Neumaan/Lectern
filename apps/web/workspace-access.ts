import { privateSessionPath } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import type { IncomingMessage, ServerResponse } from "node:http";
import { APP_ROUTES, GOOGLE_SIGN_IN_CALLBACK_PATH, releaseIdentityHeader } from "@acme/config";
import { safeFetch } from "@acme/http";
import type { Connect } from "vite";
import { signInSessionPath, startSignInSession } from "./sign-in-session.ts";

const developmentAssets = /^\/(?:@(?:vite|id|fs)\/|@react-refresh$|src\/|node_modules\/)/u;
const builtAssets = /^\/assets\/[^/]+\.(?:css|js|woff2?|svg|png|webp)$/u;
const workspacePaths = new Set([APP_ROUTES.workspace, `${APP_ROUTES.workspace}/`]);

function assetRequest(path: string, request: IncomingMessage, development: boolean) {
  if (request.headers.accept?.includes("text/html")) return false;
  return (
    !/\.html(?:\/|$)|%/iu.test(path) && (builtAssets.test(path) || (development && developmentAssets.test(path)))
  );
}

async function hasWorkspaceSession(apiOrigin: string, cookies: string | undefined) {
  const authorization = workspaceCookieAuthorization(cookies);
  if (authorization === undefined) return false;
  const session = await safeFetch(`${apiOrigin}${privateSessionPath}`, {
    headers: { authorization },
    empty: true,
    maxAttempts: 1,
    deadlineMs: 2000,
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

function navigate(
  { path, signedIn }: { path: string; signedIn: boolean },
  request: IncomingMessage,
  response: ServerResponse,
  next: Next,
) {
  if (path === "/sign-in" || path === GOOGLE_SIGN_IN_CALLBACK_PATH) {
    if (signedIn) redirect(response, APP_ROUTES.workspace);
    else serveDocument(request, "/sign-in.html", next);
    return;
  }
  if (!signedIn) return redirect(response, "/sign-in");
  if (workspacePaths.has(path)) return serveDocument(request, "/index.html", next);
  sendPage(request, response, {
    status: 404,
    title: "Page not found",
    content: '<a href="/app">Back to workspace</a>',
  });
}

export function guardWorkspace(
  apiOrigin: string,
  development: boolean,
  release?: string,
): Connect.NextHandleFunction {
  return handleNavigation(async (request, response, next) => {
    if (release !== undefined) response.setHeader(releaseIdentityHeader, release);
    const path = URL.parse(request.url ?? "", "http://localhost")?.pathname;
    if (path === undefined || assetRequest(path, request, development)) return next();
    response.setHeader("cache-control", "no-store");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-robots-tag", "noindex, nofollow");
    if (path === signInSessionPath) return startSignInSession(apiOrigin, request, response);
    if (rejectedMethod(request, response)) return;
    const signedIn = await hasWorkspaceSession(apiOrigin, request.headers.cookie);
    navigate({ path, signedIn }, request, response, next);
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
function sendPage(
  request: IncomingMessage,
  response: ServerResponse,
  { status, title, content = "" }: { status: number; title: string; content?: string },
) {
  response.statusCode = status;
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.end(
    request.method === "HEAD"
      ? undefined
      : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><main><h1>${title}</h1>${content}</main></html>`,
  );
}
