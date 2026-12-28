import {
  publicContentSchema,
  publicFeaturesSchema,
  publicLocalizationSchema,
  publicSettingsSchema,
  publicThemeSchema,
} from "@acme/config";
import { inferRPCMethodFromContractRouter, oc } from "@orpc/contract";
import { contractErrors } from "./errors.ts";
import { workspaceReadMethod } from "./workspace-method.ts";

// Source: https://orpc.dev/docs/client/rpc-link#custom-request-method
export const contract = {
  workspace: {
    bootstrap: oc
      .route({
        method: workspaceReadMethod,
        path: "/workspace/bootstrap",
        summary: "Load public workspace settings",
        description: "Returns the configured app display name and available Artifact types.",
      })
      .errors(contractErrors)
      .output(publicSettingsSchema),
    theme: oc
      .route({ method: workspaceReadMethod, path: "/workspace/theme", summary: "Load public workspace palette" })
      .errors(contractErrors)
      .output(publicThemeSchema),
    content: oc
      .route({
        method: workspaceReadMethod,
        path: "/workspace/content",
        summary: "Load public navigation and copy",
      })
      .errors(contractErrors)
      .output(publicContentSchema),
    features: oc
      .route({
        method: workspaceReadMethod,
        path: "/workspace/features",
        summary: "Load public feature availability",
      })
      .errors(contractErrors)
      .output(publicFeaturesSchema),
    localization: oc
      .route({
        method: workspaceReadMethod,
        path: "/workspace/localization",
        summary: "Load public localization policy",
      })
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
