import {
  createApiClient,
  createPrivateAccountClient,
  type ApiClient,
  type PrivateAccountClient,
} from "@acme/api-contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient } from "@tanstack/react-query";

declare const __API_ORIGIN__: string;
/** `limitsFor("workspaceAccess").handoffDeadlineMs` of the deployment: the browser's wait for the workspace server. */
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

export function createWorkspaceClient(apiOrigin: string) {
  const client: ApiClient = createApiClient({ apiOrigin });
  const orpc = createTanstackQueryUtils(client);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  });
  return { client, orpc, queryClient };
}

export function createWorkspaceAccountClient(origin = window.location.origin): PrivateAccountClient {
  return createPrivateAccountClient({ origin, deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__ });
}

export const workspaceClient = createWorkspaceClient(__API_ORIGIN__);

/** Cache keys of the account reads that more than one page shares. */
export const preferencesQueryKey = ["account", "preferences"] as const;
export const profileQueryKey = ["account", "profile"] as const;
export const billingOverviewQueryKey = ["billing", "overview"] as const;
export const billingCreditsQueryKey = ["billing", "credits"] as const;
