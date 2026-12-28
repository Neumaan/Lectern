import { workspaceRpcMethods } from "@acme/api-contract";
import type { RPCHandler } from "@orpc/server/fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import { toSanitizedOrpcError, type ApiRequestContext } from "./error-handler.ts";

export async function sanitizeRpcError<T>(interceptor: { next(): Promise<T>; context: ApiRequestContext }) {
  try {
    return await interceptor.next();
  } catch (error) {
    throw toSanitizedOrpcError(error, interceptor.context);
  }
}

/**
 * Sends an `/rpc/*` request to the oRPC handler and reports whether it answered.
 * A workspace path gets 405 with `Allow` for any method its client never sends, and the procedure does not run.
 * CORS preflight is answered earlier, by `applyCors`.
 */
export async function handleRpcRequest(
  handler: RPCHandler<ApiRequestContext>,
  path: string,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  const allowed = workspaceRpcMethods.get(path);
  if (allowed !== undefined && request.method !== allowed) {
    void reply.code(405).header("allow", allowed).send();
    return true;
  }
  const context: ApiRequestContext = { requestId: request.id, log: request.log };
  const { matched } = await handler.handle(request, reply, { prefix: "/rpc", context });
  return matched;
}
