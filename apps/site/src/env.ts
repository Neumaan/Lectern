import { httpOriginSchema, parseSiteEnv } from "@acme/config";

export function loadSiteWorkerEnv(env: NodeJS.ProcessEnv = process.env) {
  const settings = parseSiteEnv(env);
  const site = new URL(settings.siteOrigin);
  const shareOrigin = httpOriginSchema.parse(
    env["PUBLIC_SHARE_ORIGIN"] ?? (settings.profile === "local" ? `http://localhost:${site.port}` : undefined),
  );
  const share = new URL(shareOrigin);
  if (share.hostname === site.hostname || (settings.profile === "production" && share.protocol !== "https:")) {
    throw new Error("PUBLIC_SHARE_ORIGIN must use a separate host and HTTPS for hosted builds.");
  }
  return { publicHost: site.host, shareHost: share.host, staging: env["APP_ENVIRONMENT"] === "staging" };
}
