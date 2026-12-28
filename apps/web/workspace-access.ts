import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect } from "vite";
import { guardHeaders, guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

// Methods the Fetch API refuses to build a request for. They get the 405 the guard gives any other non-GET.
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

/** Answers without the guard's decision, with the headers its own answers carry. */
function refuse(
  guard: WorkspaceGuard,
  response: ServerResponse,
  status: number,
  extra: Record<string, string> = {},
) {
  const headers = guardHeaders(guard);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return send(response, new Response(null, { status, headers }));
}

async function handle(
  guard: WorkspaceGuard,
  request: IncomingMessage,
  response: ServerResponse,
  next: Connect.NextFunction,
) {
  const url = URL.parse(request.url ?? "", `http://${request.headers.host ?? "localhost"}`);
  // A request the guard cannot read is refused, never passed on: Vite would serve it a document unchecked.
  if (url === null) return refuse(guard, response, 400);
  if (unsupportedMethods.test(request.method ?? "")) return refuse(guard, response, 405, { allow: "GET, HEAD" });
  const { decision, headers } = await guardRequest(guard, fetchRequest(request, url));
  for (const [name, value] of headers) if (name !== "set-cookie") response.setHeader(name, value);
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) response.setHeader("set-cookie", cookies);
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
