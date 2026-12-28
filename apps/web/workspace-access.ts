import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect } from "vite";
import { isStaffForwardPath, MAX_STAFF_PROXY_BODY_BYTES } from "./staff-proxy.ts";
import { guardHeaders, guardRequest, type WorkspaceGuard } from "./workspace-guard.ts";

// Methods the Fetch API refuses to build a request for. They get the 405 the guard gives any other non-GET.
const unsupportedMethods = /^(?:CONNECT|TRACE|TRACK)$/iu;

function readBoundedBody(request: IncomingMessage, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let oversized = false;
    request.on("data", (chunk: unknown) => {
      if (oversized) return;
      const bytes =
        chunk instanceof Uint8Array
          ? chunk
          : typeof chunk === "string"
            ? new TextEncoder().encode(chunk)
            : undefined;
      if (bytes === undefined) {
        reject(new TypeError("Unexpected request body chunk."));
        return;
      }
      total += bytes.byteLength;
      if (total > maxBytes) {
        oversized = true;
        chunks.length = 0;
        resolve(null);
        return;
      }
      chunks.push(bytes);
    });
    request.on("error", (error) => {
      if (!oversized) reject(error);
    });
    request.on("end", () => {
      if (oversized) return;
      const buffer = new ArrayBuffer(total);
      const body = new Uint8Array(buffer);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
      }
      resolve(body);
    });
  });
}

function fetchRequest(request: IncomingMessage, url: URL, body?: Uint8Array<ArrayBuffer>) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  return new Request(url, { method: request.method ?? "GET", headers, ...(body === undefined ? {} : { body }) });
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
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (request.method === "POST" && isStaffForwardPath(url.pathname)) {
    const read = await readBoundedBody(request, MAX_STAFF_PROXY_BODY_BYTES);
    if (read === null) return refuse(guard, response, 413);
    if (read.byteLength > 0) body = read;
  }
  const { decision, headers } = await guardRequest(guard, fetchRequest(request, url, body));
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
