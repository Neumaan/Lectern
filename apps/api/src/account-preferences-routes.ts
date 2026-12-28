import { privateAccessErrors, privateAccountContract, privateRpcPrefix } from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import { getAccountPreferences, saveAccountTheme, type Database } from "@acme/db";
import { implement } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fastify";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import type { ApiRequestContext } from "./error-handler.ts";
import { sanitizeRpcError } from "./rpc-routes.ts";

type PreferencesContext = ApiRequestContext & { principal: Principal };

export function registerAccountPreferencesRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  database: Database,
) {
  const os = implement(privateAccountContract).$context<PreferencesContext>();
  const router = os.router({
    account: {
      preferences: {
        get: os.account.preferences.get.handler(({ context: { principal } }) =>
          database.withTenant(principal.tenantId, (tx) => getAccountPreferences(tx, principal.userId)),
        ),
        update: os.account.preferences.update.handler(({ input: { theme }, context: { principal } }) =>
          database.withTenant(principal.tenantId, (tx) =>
            theme === undefined
              ? getAccountPreferences(tx, principal.userId)
              : saveAccountTheme(tx, principal.userId, theme),
          ),
        ),
      },
    },
  });
  const handler = new RPCHandler<PreferencesContext>(router, { interceptors: [sanitizeRpcError] });

  api.post(`${privateRpcPrefix}/*`, async (request, reply) => {
    const { principal } = request;
    if (principal === null) return reply.code(401).send(privateAccessErrors.unauthorized);
    const context = { principal, requestId: request.id, log: request.log };
    const { matched } = await handler.handle(request, reply, { prefix: privateRpcPrefix, context });
    if (!matched) return reply.code(404).send(privateAccessErrors.unavailable);
    return reply;
  });
}
