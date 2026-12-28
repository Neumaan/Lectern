import {
  createApiClient,
  createPrivateAccountClient,
  type ApiClient,
  type PrivateAccountClient,
} from "@acme/api-contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient } from "@tanstack/react-query";

declare const __API_ORIGIN__: string;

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
  return createPrivateAccountClient({ origin });
}

export const workspaceClient = createWorkspaceClient(__API_ORIGIN__);
