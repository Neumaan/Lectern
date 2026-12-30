import {
  createClerkSessionProvider,
  createClerkWorkspaceAuth,
  type AccountDirectory,
  type StaffMembershipCheck,
} from "@acme/auth";
import type { BillingSettings } from "@acme/billing";
import { googleAvatarOrigin, limitsFor, parseOutboundEnv } from "@acme/config";
import type { createLogger } from "@acme/logger";
import type { loadApiEnv } from "./env.ts";

/** The providers the API calls. Render and Infisical belong to the staging operator tooling. */
const calledProviders = ["clerk", "r2", "sentry", "upstash", "dodo", "brevo"] as const;

/**
 * The budgets the API hands to `@acme/auth`, `@acme/storage` and its settings delivery, read once from the
 * environment.
 * Throws `ProviderBudgetError` when a Clerk or R2 budget exceeds the process HTTP budget, so the API never starts
 * with a budget that would be silently lowered.
 */
export function loadOutboundBudgets(env: NodeJS.ProcessEnv) {
  const { limits, http, providers } = parseOutboundEnv(env, calledProviders);
  return {
    dodo: { ...http, ...providers.dodo },
    brevo: { ...http, ...providers.brevo },
    clerk: { ...providers.clerk, http },
    r2: { ...providers.r2, http },
    sentry: providers.sentry,
    upstash: providers.upstash,
    workspaceSession: limitsFor("workspaceSession", limits),
    clerkWebhook: limitsFor("clerkWebhook", limits),
    emailChange: limitsFor("emailChange", limits),
    staffAuthorization: limitsFor("staffAuthorization", limits),
    emailDelivery: limitsFor("emailDelivery", limits),
    settingsDelivery: limitsFor("settingsDelivery", limits),
    catalogCheck: limitsFor("catalogCheck", limits),
    checkout: limitsFor("checkout", limits),
    purchaseSync: limitsFor("purchaseSync", limits),
    dodoWebhook: limitsFor("dodoWebhook", limits),
  };
}

export type OutboundBudgets = ReturnType<typeof loadOutboundBudgets>;

/** Dodo within its budgets, or `undefined` without a key. Failures are logged without any request content. */
export function configureBilling(
  apiKey: string | undefined,
  { dodo, catalogCheck, checkout, purchaseSync }: OutboundBudgets,
  logger: ReturnType<typeof createLogger>,
): BillingSettings | undefined {
  if (!apiKey) return undefined;
  const onFailure: BillingSettings["dodo"]["onFailure"] = (failure) =>
    logger.warn({ errCode: failure.code, status: failure.status }, "Dodo request failed");
  return { dodo: { ...dodo, apiKey, onFailure }, catalogCheck, checkout, purchaseSync };
}

/** Workspace sign-in through Clerk within the Clerk and session budgets, or `undefined` without Clerk settings. */
export function configureWorkspaceAuth(
  settings: ReturnType<typeof loadApiEnv>,
  budgets: OutboundBudgets,
  logger: ReturnType<typeof createLogger>,
) {
  if (!settings.clerk) return undefined;
  const options = { ...settings.clerk, workspaceOrigin: settings.api.workspaceOrigin };
  const provider = createClerkSessionProvider({
    ...options,
    ...budgets.clerk,
    listPageSize: budgets.workspaceSession.listPageSize,
    onInvalidToken: () => logger.debug("Clerk rejected the session token"),
    onProviderFailure: () => logger.warn("Clerk session service unavailable"),
  });
  return (accounts: AccountDirectory, isStaff?: StaffMembershipCheck) =>
    createClerkWorkspaceAuth(
      {
        ...options,
        ...budgets.workspaceSession,
        ...budgets.staffAuthorization,
        avatarOrigin: googleAvatarOrigin,
        isStaff,
        onEmailCleanupFailure: () => logger.warn("Clerk did not remove the previous sign-in email"),
      },
      provider,
      accounts,
    );
}
