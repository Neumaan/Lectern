import { limitsFor, parseLimitsEnv, parseOutboundEnv } from "@acme/config";

/**
 * The budgets the API hands to `@acme/auth` and `@acme/storage`, read once from the environment.
 * Throws `ProviderBudgetError` when a provider budget exceeds the process HTTP budget, so the API never starts
 * with a budget that would be silently lowered.
 */
export function loadOutboundBudgets(env: NodeJS.ProcessEnv) {
  const { http, providers } = parseOutboundEnv(env);
  return {
    clerk: { ...providers.clerk, http },
    r2: { ...providers.r2, http },
    workspaceSession: limitsFor("workspaceSession", parseLimitsEnv(env)),
  };
}

export type OutboundBudgets = ReturnType<typeof loadOutboundBudgets>;
