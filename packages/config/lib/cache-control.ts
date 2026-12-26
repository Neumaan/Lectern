/**
 * Cache-Control values of the staging host policy. Hosts send them and release smoke expects them, so
 * both read them here.
 */
export const cacheControl = {
  /** Private, guest, error and API responses. */
  noStore: "no-store",
  /** Public HTML and unversioned public assets: cached, but revalidated on every use. */
  revalidate: "public, no-cache",
  /** Fingerprinted public assets, which never change under the same URL. */
  immutable: "public, max-age=31536000, immutable",
} as const;
