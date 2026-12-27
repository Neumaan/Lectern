import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect } from "vite";
import { guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

// Methods the Fetch API refuses to build a request for. The guard answers them as it answers any other non-GET.
const unsupportedMethods = /^(?:CONNECT|TRACE|TRACK)$/iu;

function fetchRequest(request: IncomingMessage, url: URL) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  return new Request(url, { method: request.method ?? "GET", headers });
}

async function send(response: ServerResponse, reply: Response) {
  response.statusCode = reply.status;
  for (const [name, value] of reply.headers) if (name !== "set-cookie") response.setHeader(name, value);
  const cookies = reply.headers.getSetCookie();
  if (cookies.length > 0) response.setHeader("set-cookie", cookies);
  response.end(reply.body === null ? undefined : new Uint8Array(await reply.arrayBuffer()));
}

async function handle(
  guard: WorkspaceGuard,
  request: IncomingMessage,
  response: ServerResponse,
  next: Connect.NextFunction,
) {
  const url = URL.parse(request.url ?? "", `http://${request.headers.host ?? "localhost"}`);
  if (url === null) return next();
  if (unsupportedMethods.test(request.method ?? "")) {
    return send(response, new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }));
  }
  const { decision, headers } = await guardRequest(guard, fetchRequest(request, url));
  for (const [name, value] of headers) response.setHeader(name, value);
  if (decision.kind === "asset") return next();
  if (decision.kind === "document") {
    request.url = decision.path;
    return next();
  }
  return send(response, decision.response);
}

/** Runs the workspace access check as Vite dev and preview middleware. */
export function guardWorkspace(guard: WorkspaceGuard): Connect.NextHandleFunction {
  async function guarded(request: IncomingMessage, response: ServerResponse, next: Connect.NextFunction) {
    try {
      await handle(guard, request, response, next);
    } catch (error) {
      next(error);
    }
  }
  return (request, response, next) => {
    void guarded(request, response, next);
  };
}
