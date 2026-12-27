import { cacheControl, releaseIdentityHeader } from "@acme/config";

const fingerprintedAsset = /^\/_astro\/[^/]+\.[\w-]{8}\.[\w]+$/u;

/** `publicSite` marks the public host. `release` is the build's release identity, absent for local builds. */
export type SitePolicy = { publicSite: boolean; staging: boolean; release?: string | undefined };

export function withSiteHeaders(
  response: Response,
  url: URL,
  { publicSite, staging, release }: SitePolicy,
): Response {
  const headers = new Headers(response.headers);
  if (release !== undefined) headers.set(releaseIdentityHeader, release);
  const asset = fingerprintedAsset.test(url.pathname);
  if (!publicSite || response.status >= 400) headers.set("Cache-Control", cacheControl.noStore);
  else if (asset) headers.set("Cache-Control", cacheControl.immutable);
  else headers.set("Cache-Control", cacheControl.revalidate);
  if (staging) headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
