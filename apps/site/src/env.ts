import {
  httpOriginSchema,
  limitsFor,
  parseLimitsEnv,
  parseReleaseIdentity,
  parseSiteEnv,
  projectPublicBranding,
  projectPublicContent,
  projectPublicLocalization,
  resolveEnvironment,
  workerDeployment,
} from "@acme/config";
import { localStack } from "@acme/local-stack";

export function loadPublicSiteEnv(env: NodeJS.ProcessEnv = process.env) {
  const site = parseSiteEnv(env);
  return {
    ...site,
    staging: env["APP_ENVIRONMENT"] === "staging",
    /** The page reads the published settings once each, within the deployment's HTTP deadline. */
    runtimeConfigDeadlineMs: limitsFor("http", parseLimitsEnv(env)).deadlineMs,
    // What the built pages show until the published settings load.
    content: projectPublicContent(site.productSettings),
    localization: projectPublicLocalization(site.productSettings),
    branding: projectPublicBranding(site.productSettings),
  };
}

export function loadSiteWorkerEnv(env: NodeJS.ProcessEnv = process.env) {
  const settings = loadPublicSiteEnv(env);
  const site = new URL(settings.siteOrigin);
  const shareOrigin = httpOriginSchema.parse(
    env["PUBLIC_SHARE_ORIGIN"] ??
      (settings.profile === "local" ? `http://${localStack.guestHost}:${site.port}` : undefined),
  );
  const share = new URL(shareOrigin);
  if (share.hostname === site.hostname || (settings.profile === "production" && share.protocol !== "https:")) {
    throw new Error("PUBLIC_SHARE_ORIGIN must use a separate host and HTTPS for hosted builds.");
  }
  if (settings.profile === "production") {
    const workspace = new URL(settings.workspaceUrl);
    const api = new URL(httpOriginSchema.parse(env["PUBLIC_API_ORIGIN"]));
    if (api.protocol !== "https:") throw new Error("PUBLIC_API_ORIGIN must use HTTPS for hosted builds.");
    const hosts = new Set([site.hostname, share.hostname, workspace.hostname, api.hostname]);
    if (hosts.size !== 4) throw new Error("Public, guest, workspace and API origins must use separate hosts.");
  }
  return {
    publicHost: site.host,
    shareHost: share.host,
    staging: settings.staging,
    release: parseReleaseIdentity(env),
    /** The Worker this build deploys to, named for its environment. */
    worker: workerDeployment("site", resolveEnvironment(env)),
  };
}
