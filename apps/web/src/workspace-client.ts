import { createApiClient, type ApiClient } from "@acme/api-contract";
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

export const workspaceClient = createWorkspaceClient(__API_ORIGIN__);
