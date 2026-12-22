import { publicSettingsSchema } from "@acme/config";
import { createORPCClient } from "@orpc/client";
import { RPCLink, type RPCLinkOptions } from "@orpc/client/fetch";
import { inferRPCMethodFromContractRouter, oc, type ContractRouterClient } from "@orpc/contract";
import { contractErrors } from "./errors.ts";

// Source: https://orpc.dev/docs/client/rpc-link#custom-request-method
export const contract = {
  workspace: {
    bootstrap: oc
      .route({
        method: "GET",
        path: "/workspace/bootstrap",
        summary: "Load public workspace settings",
        description: "Returns the configured app display name and available Artifact types.",
      })
      .errors(contractErrors)
      .output(publicSettingsSchema),
  },
};

export type ApiContract = typeof contract;
export type ApiClient = ContractRouterClient<ApiContract>;

export type ApiClientOptions = {
  apiOrigin: string;
  transport?: RPCLinkOptions<Record<never, never>>["fetch"];
};

export function createApiClient(options: ApiClientOptions): ApiClient {
  const linkOptions: RPCLinkOptions<Record<never, never>> = {
    url: `${options.apiOrigin.replace(/\/$/u, "")}/rpc`,
    method: inferRPCMethodFromContractRouter(contract),
  };
  if (options.transport !== undefined) {
    linkOptions.fetch = options.transport;
  }
  const link = new RPCLink(linkOptions);
  return createORPCClient(link);
}
