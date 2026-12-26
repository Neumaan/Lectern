import { limitsFor, parseOutboundEnv } from "@acme/config";

/** The providers the API calls. Render and Infisical belong to the staging operator tooling. */
const calledProviders = ["clerk", "r2"] as const;

/**
 * The budgets the API hands to `@acme/auth` and `@acme/storage`, read once from the environment.
 * Throws `ProviderBudgetError` when a Clerk or R2 budget exceeds the process HTTP budget, so the API never starts
 * with a budget that would be silently lowered.
 */
export function loadOutboundBudgets(env: NodeJS.ProcessEnv) {
  const { limits, http, providers } = parseOutboundEnv(env, calledProviders);
  return {
    clerk: { ...providers.clerk, http },
    r2: { ...providers.r2, http },
    workspaceSession: limitsFor("workspaceSession", limits),
  };
}

export type OutboundBudgets = ReturnType<typeof loadOutboundBudgets>;
