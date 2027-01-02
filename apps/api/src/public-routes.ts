import { contract, privateRpcPrefix, staffConsoleAccessPath } from "@acme/api-contract";
import {
  billingCatalogFor,
  localOrigins,
  projectPublicBranding,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  projectPublicSettings,
  projectPublicTheme,
  publicBrandingPath,
  publicContentPath,
  publicContentSchema,
  publicFeaturesPath,
  publicFeaturesSchema,
  publicLocalizationPath,
  publicLocalizationSchema,
  releaseIdentityHeader,
} from "@acme/config";
import { implement, type AnyRouter } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fastify";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiRequestContext } from "./error-handler.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";
import { applyCors, isPrivateRequest } from "./request-policy.ts";
import { handleRpcRequest, sanitizeRpcError } from "./rpc-routes.ts";

export const publicSitePaths = new Set([
  publicBrandingPath,
  publicContentPath,
  publicFeaturesPath,
  publicLocalizationPath,
]);

export function createPublicRpcHandler(store: PublicSettingsStore, extraRouter?: Record<string, AnyRouter>) {
  const os = implement(contract).$context<ApiRequestContext>();
  const readSettings = async () => (await store.read()).settings;
  const readContent = async () => {
    const settings = await readSettings();
    return projectPublicContent(settings, billingCatalogFor(settings).plans);
  };
  const router = {
    ...extraRouter,
    ...os.router({
      workspace: {
        bootstrap: os.workspace.bootstrap.handler(async () => projectPublicSettings(await readSettings())),
        theme: os.workspace.theme.handler(async () => projectPublicTheme(await readSettings())),
        content: os.workspace.content.handler(readContent),
        features: os.workspace.features.handler(async () => projectPublicFeatures(await readSettings())),
        localization: os.workspace.localization.handler(async () =>
          projectPublicLocalization(await readSettings()),
        ),
      },
    }),
  };
  return new RPCHandler<ApiRequestContext>(router, { interceptors: [sanitizeRpcError] });
}

function resolveAllowedOrigin(
  path: string,
  route: string | undefined,
  workspaceOrigin: string,
  siteOrigin: string,
): string | undefined {
  if (
    route === staffConsoleAccessPath ||
    path === staffConsoleAccessPath ||
    path === privateRpcPrefix ||
    path.startsWith(`${privateRpcPrefix}/`) ||
    path.startsWith("/private/billing/invoices/")
  ) {
    return undefined;
  }
  return publicSitePaths.has(path) ? siteOrigin : workspaceOrigin;
}

export function createPublicRequestHook(params: {
  workspaceOrigin?: string | undefined;
  siteOrigin?: string | undefined;
  release?: string | undefined;
  noStorePaths: ReadonlySet<string>;
  handler: ReturnType<typeof createPublicRpcHandler>;
}) {
  const workspaceOrigin = params.workspaceOrigin ?? localOrigins.workspace;
  const siteOrigin = params.siteOrigin ?? workspaceOrigin;
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const path = request.url.split("?", 1)[0] ?? "";
    const route = request.routeOptions.url;
    const privateRequest = isPrivateRequest(path);
    // The API answers no page, so a search engine has nothing to index on its host.
    reply.header("x-robots-tag", "noindex, nofollow");
    if (params.release !== undefined) reply.header(releaseIdentityHeader, params.release);
    if (
      privateRequest ||
      params.noStorePaths.has(path) ||
      (route !== undefined && params.noStorePaths.has(route))
    ) {
      reply.header("cache-control", "no-store");
    }
    const allowedOrigin = resolveAllowedOrigin(path, route, workspaceOrigin, siteOrigin);
    if (applyCors(request, reply, allowedOrigin, privateRequest)) return reply;
    if (request.url.startsWith("/rpc/") && (await handleRpcRequest(params.handler, path, request, reply))) {
      return reply;
    }
    return undefined;
  };
}

export function registerPublicRoutes(
  api: { get(path: string, handler: () => Promise<unknown>): unknown },
  store: PublicSettingsStore,
) {
  const read = async () => (await store.read()).settings;
  api.get(publicBrandingPath, async () => projectPublicBranding(await read()));
  api.get(publicContentPath, async () => {
    const settings = await read();
    return publicContentSchema.parse(projectPublicContent(settings, billingCatalogFor(settings).plans));
  });
  api.get(publicFeaturesPath, async () => publicFeaturesSchema.parse(projectPublicFeatures(await read())));
  api.get(publicLocalizationPath, async () =>
    publicLocalizationSchema.parse(projectPublicLocalization(await read())),
  );
}
