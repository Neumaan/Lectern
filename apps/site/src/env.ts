import {
  httpOriginSchema,
  limitsFor,
  localOrigins,
  parseLimitsEnv,
  parseReleaseIdentity,
  parseSiteEnv,
  projectPublicBranding,
  projectPublicContent,
  projectPublicLocalization,
  resolveEnvironment,
  workerDeployment,
  type Profile,
} from "@acme/config";
import { localStack } from "@acme/local-stack";

export function loadPublicSiteEnv(env: NodeJS.ProcessEnv = process.env) {
  const site = parseSiteEnv(env);
  const limits = parseLimitsEnv(env);
  const http = limitsFor("http", limits);
  return {
    ...site,
    supportEmail: env["SUPPORT_EMAIL"],
    staging: env["APP_ENVIRONMENT"] === "staging",
    sessionCheckDeadlineMs: limitsFor("workspaceAccess", limits).checkDeadlineMs,
    /** The page reads the published settings once each, within the deployment's HTTP deadline. */
    runtimeConfigDeadlineMs: http.deadlineMs,
    http,
    // What the built pages show until the published settings load.
    content: projectPublicContent(site.productSettings),
    localization: projectPublicLocalization(site.productSettings),
    branding: projectPublicBranding(site.productSettings),
  };
}

function originSetting(raw: string | undefined, profile: Profile, localOrigin: string) {
  return new URL(httpOriginSchema.parse(raw ?? (profile === "local" ? localOrigin : undefined)));
}

export function loadSiteWorkerEnv(env: NodeJS.ProcessEnv = process.env) {
  const settings = loadPublicSiteEnv(env);
  const site = new URL(settings.siteOrigin);
  const share = originSetting(
    env["PUBLIC_SHARE_ORIGIN"],
    settings.profile,
    `http://${localStack.guestHost}:${site.port}`,
  );
  const publicAlias = site.hostname === localStack.siteHost && share.hostname === localStack.host;
  const sameHost = publicAlias || share.hostname === site.hostname;
  if (sameHost || (settings.profile === "production" && share.protocol !== "https:")) {
    throw new Error("PUBLIC_SHARE_ORIGIN must use a separate host and HTTPS for hosted builds.");
  }
  const api = originSetting(env["PUBLIC_API_ORIGIN"], settings.profile, localOrigins.api);
  if (settings.profile === "production") {
    const workspace = new URL(settings.workspaceUrl);
    if (api.protocol !== "https:") throw new Error("PUBLIC_API_ORIGIN must use HTTPS for hosted builds.");
    const hosts = new Set([site.hostname, share.hostname, workspace.hostname, api.hostname]);
    if (hosts.size !== 4) throw new Error("Public, guest, workspace and API origins must use separate hosts.");
  }
  return {
    publicHost: site.host,
    shareHost: share.host,
    apiOrigin: api.origin,
    staging: settings.staging,
    release: parseReleaseIdentity(env),
    /** The Worker this build deploys to, named for its environment. */
    worker: workerDeployment("site", resolveEnvironment(env)),
  };
}
