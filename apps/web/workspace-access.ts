import { privateSessionPath } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import type { IncomingMessage, ServerResponse } from "node:http";
import { APP_ROUTES } from "@acme/config";
import { safeFetch } from "@acme/http";
import type { Connect } from "vite";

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

export function guardWorkspace(apiOrigin: string, development: boolean): Connect.NextHandleFunction {
  return handleNavigation(async (request, response, next) => {
    const path = URL.parse(request.url ?? "", "http://localhost")?.pathname;
    if (path === undefined || assetRequest(path, request, development)) return next();
    response.setHeader("cache-control", "no-store");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-robots-tag", "noindex, nofollow");
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.statusCode = 405;
      response.setHeader("allow", "GET, HEAD");
      response.end();
      return;
    }

    if (path === "/sign-in") return sendPage(request, response, { status: 200, title: "Sign in" });

    if (!(await hasWorkspaceSession(apiOrigin, request.headers.cookie))) {
      response.statusCode = 302;
      response.setHeader("location", "/sign-in");
      response.end();
      return;
    }
    if (workspacePaths.has(path)) {
      request.url = "/index.html";
      next();
      return;
    }
    sendPage(request, response, {
      status: 404,
      title: "Page not found",
      content: '<a href="/app">Back to workspace</a>',
    });
  });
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
