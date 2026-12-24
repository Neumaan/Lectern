import { astro, FetchState } from "astro/fetch";

type SiteBindings = {
  PUBLIC_HOST: string;
  SHARE_HOST: string;
  STAGING: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
};

const guestPath = /^\/[^/]+\/[^/]+\/?$/u;
const assetPath = /^\/_astro\//u;
const fingerprintedAsset = /^\/_astro\/[^/]+[.-][\w-]{8,}\.[\w]+$/u;

function serve(request: Request, url: URL, env: SiteBindings) {
  if (url.host === env.PUBLIC_HOST) return env.ASSETS.fetch(request);
  if (url.host === env.SHARE_HOST && guestPath.test(url.pathname) && !assetPath.test(url.pathname)) {
    return astro(new FetchState(request));
  }
  return new Response("Not found", { status: 404 });
}

function cacheControl(url: URL, response: Response, env: SiteBindings) {
  if (url.host !== env.PUBLIC_HOST || response.status >= 400) return "no-store";
  return fingerprintedAsset.test(url.pathname) ? "public, max-age=31536000, immutable" : "public, no-cache";
}

export default {
  async fetch(request: Request, env: SiteBindings) {
    const url = new URL(request.url);
    const response = await serve(request, url, env);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", cacheControl(url, response, env));
    if (env.STAGING === "true") headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};
