import { parseSiteWorkerBindings } from "@acme/config";
import { astro, FetchState } from "astro/fetch";
import { withSiteHeaders } from "./site-headers.ts";

type SiteBindings = Readonly<Record<string, unknown>> & { ASSETS: { fetch(request: Request): Promise<Response> } };
type SiteHosts = ReturnType<typeof parseSiteWorkerBindings>;

/** `copy.notFoundSiteMessage` of the build's settings, passed in by the build. */
declare const __SITE_NOT_FOUND_MESSAGE__: string;

const guestPath = /^\/[^/]+\/[^/]+\/?$/u;
const assetPath = /^\/_astro\//u;

function serve(request: Request, url: URL, env: SiteBindings, hosts: SiteHosts) {
  if (url.host === hosts.publicHost) return env.ASSETS.fetch(request);
  if (url.host === hosts.shareHost && guestPath.test(url.pathname) && !assetPath.test(url.pathname)) {
    return astro(new FetchState(request));
  }
  return new Response(__SITE_NOT_FOUND_MESSAGE__, { status: 404 });
}

export default {
  async fetch(request: Request, env: SiteBindings) {
    const hosts = parseSiteWorkerBindings(env);
    const url = new URL(request.url);
    const response = await serve(request, url, env, hosts);
    return withSiteHeaders(response, url, {
      publicSite: url.host === hosts.publicHost,
      staging: hosts.staging,
      release: hosts.release,
    });
  },
};
