import { parseSiteWorkerBindings } from "@acme/config";
import { localStack } from "@acme/local-stack";
import type { HttpBudget } from "@acme/http";
import { astro, FetchState } from "astro/fetch";
import { createGuestCopyReader, type GuestUnavailablePage } from "./guest-copy.ts";
import { withSiteHeaders } from "./site-headers.ts";

type SiteBindings = Readonly<Record<string, unknown>> & { ASSETS: { fetch(request: Request): Promise<Response> } };
type SiteHosts = ReturnType<typeof parseSiteWorkerBindings>;

/** `copy.notFoundSiteMessage` of the build's settings, passed in by the build. */
declare const __SITE_NOT_FOUND_MESSAGE__: string;
declare const __GUEST_UNAVAILABLE_PAGE__: GuestUnavailablePage;
declare const __SITE_HTTP_BUDGET__: HttpBudget;

const guestPath = /^\/[^/]+\/[^/]+\/?$/u;
const assetPath = /^\/_astro\//u;

// Stack readiness and Node clients connect by address because Windows only resolves *.localhost in browsers.
function isPublicHost(url: URL, hosts: SiteHosts) {
  return (
    url.host === hosts.publicHost ||
    (hosts.publicHost === `${localStack.siteHost}:${url.port}` && url.hostname === localStack.host)
  );
}

async function serve(request: Request, url: URL, env: SiteBindings, hosts: SiteHosts) {
  if (isPublicHost(url, hosts)) return env.ASSETS.fetch(request);
  const copy = createGuestCopyReader({
    apiOrigin: hosts.apiOrigin,
    http: __SITE_HTTP_BUDGET__,
    built: { unavailablePage: __GUEST_UNAVAILABLE_PAGE__, notFoundMessage: __SITE_NOT_FOUND_MESSAGE__ },
    // workerd records a reported error in the Worker's logs without failing the response (D-037).
    report: (error) => reportError(error),
  });
  if (url.host === hosts.shareHost && guestPath.test(url.pathname) && !assetPath.test(url.pathname)) {
    const state = new FetchState(request);
    state.locals.guestUnavailablePage = await copy.unavailablePage();
    return astro(state);
  }
  return new Response(await copy.notFoundMessage(), { status: 404 });
}

export default {
  async fetch(request: Request, env: SiteBindings) {
    const hosts = parseSiteWorkerBindings(env);
    const url = new URL(request.url);
    const response = await serve(request, url, env, hosts);
    return withSiteHeaders(response, url, {
      publicSite: isPublicHost(url, hosts),
      staging: hosts.staging,
      release: hosts.release,
    });
  },
};
