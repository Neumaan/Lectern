import {
  publicContentSchema,
  publicFeaturesSchema,
  publicLocalizationSchema,
  publicSettingsSchema,
  publicThemeSchema,
} from "@acme/config";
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
    theme: oc
      .route({ method: "GET", path: "/workspace/theme", summary: "Load public workspace palette" })
      .errors(contractErrors)
      .output(publicThemeSchema),
    content: oc
      .route({ method: "GET", path: "/workspace/content", summary: "Load public navigation and copy" })
      .errors(contractErrors)
      .output(publicContentSchema),
    features: oc
      .route({ method: "GET", path: "/workspace/features", summary: "Load public feature availability" })
      .errors(contractErrors)
      .output(publicFeaturesSchema),
    localization: oc
      .route({ method: "GET", path: "/workspace/localization", summary: "Load public localization policy" })
      .errors(contractErrors)
      .output(publicLocalizationSchema),
  },
};

export type ApiContract = typeof contract;

const rpcMethod = inferRPCMethodFromContractRouter(contract);

/** The HTTP method the client link sends to each `/rpc/workspace/*` path. The server accepts only that method. */
export const workspaceRpcMethods: ReadonlyMap<string, string> = new Map(
  Object.keys(contract.workspace).map((name) => [
    `/rpc/workspace/${name}`,
    rpcMethod(undefined, ["workspace", name]),
  ]),
);

export type ApiClient = ContractRouterClient<ApiContract>;

export type ApiClientOptions = {
  apiOrigin: string;
  transport?: RPCLinkOptions<Record<never, never>>["fetch"];
};

export function createApiClient(options: ApiClientOptions): ApiClient {
  const linkOptions: RPCLinkOptions<Record<never, never>> = {
    url: `${options.apiOrigin.replace(/\/$/u, "")}/rpc`,
    method: rpcMethod,
  };
  if (options.transport !== undefined) {
    linkOptions.fetch = options.transport;
  }
  const link = new RPCLink(linkOptions);
  return createORPCClient(link);
}
