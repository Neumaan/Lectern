import { astro, FetchState } from "astro/fetch";
import { withSiteHeaders } from "./site-headers.ts";

type SiteBindings = {
  PUBLIC_HOST: string;
  SHARE_HOST: string;
  STAGING: string;
  /** Empty for an unidentified local build. */
  RELEASE: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
};

/** `copy.notFoundSiteMessage` of the build's settings, passed in by the build. */
declare const __SITE_NOT_FOUND_MESSAGE__: string;

const guestPath = /^\/[^/]+\/[^/]+\/?$/u;
const assetPath = /^\/_astro\//u;

function serve(request: Request, url: URL, env: SiteBindings) {
  if (url.host === env.PUBLIC_HOST) return env.ASSETS.fetch(request);
  if (url.host === env.SHARE_HOST && guestPath.test(url.pathname) && !assetPath.test(url.pathname)) {
    return astro(new FetchState(request));
  }
  return new Response(__SITE_NOT_FOUND_MESSAGE__, { status: 404 });
}

export default {
  async fetch(request: Request, env: SiteBindings) {
    const url = new URL(request.url);
    const response = await serve(request, url, env);
    return withSiteHeaders(response, url, {
      publicSite: url.host === env.PUBLIC_HOST,
      staging: env.STAGING === "true",
      release: env.RELEASE === "" ? undefined : env.RELEASE,
    });
  },
};
