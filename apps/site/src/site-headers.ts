const fingerprintedAsset = /^\/_astro\/[^/]+\.[\w-]{8}\.[\w]+$/u;

export function withSiteHeaders(response: Response, url: URL, publicSite: boolean, staging: boolean): Response {
  const headers = new Headers(response.headers);
  const asset = fingerprintedAsset.test(url.pathname);
  if (!publicSite || response.status >= 400) headers.set("Cache-Control", "no-store");
  else if (asset) headers.set("Cache-Control", "public, max-age=31536000, immutable");
  else headers.set("Cache-Control", "public, no-cache");
  if (staging) headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
