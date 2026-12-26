import { limitsFor, parseLimitsEnv, parseProvidersEnv } from "@acme/config";

/**
 * The budgets the API hands to `@acme/auth` and `@acme/storage`, read once from the environment.
 * Each provider's deadline and attempts narrow the process HTTP budget inside `@acme/http`.
 */
export function loadOutboundBudgets(env: NodeJS.ProcessEnv) {
  const limits = parseLimitsEnv(env);
  const providers = parseProvidersEnv(env);
  const http = limitsFor("http", limits);
  return {
    clerk: { ...providers.clerk, http },
    r2: { ...providers.r2, http },
    workspaceSession: limitsFor("workspaceSession", limits),
  };
}

export type OutboundBudgets = ReturnType<typeof loadOutboundBudgets>;
