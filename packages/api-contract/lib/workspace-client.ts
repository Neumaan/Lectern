import { createORPCClient } from "@orpc/client";
import { RPCLink, type RPCLinkOptions } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { workspaceReadMethod } from "./workspace-method.ts";
import type { ApiContract } from "./workspace.ts";

export type ApiClient = ContractRouterClient<ApiContract>;

export type ApiClientOptions = {
  apiOrigin: string;
  transport?: RPCLinkOptions<Record<never, never>>["fetch"];
};

export function createApiClient({ apiOrigin, transport }: ApiClientOptions): ApiClient {
  return createORPCClient(
    new RPCLink({
      url: `${apiOrigin.replace(/\/$/u, "")}/rpc`,
      method: workspaceReadMethod,
      ...(transport === undefined ? {} : { fetch: transport }),
    }),
  );
}
