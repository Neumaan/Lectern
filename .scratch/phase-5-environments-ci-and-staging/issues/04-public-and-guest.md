# 04. Serve public and guest routes independently

Status: ready-for-agent

**What to build** — A visitor can open static pages and a guest can open the unavailable state without crossing into the private workspace.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [x] Run the built Astro surfaces in the Workers runtime with isolated bindings. Verify direct visits and refreshes on the public, help and guest routes.
- [x] Confirm request-time guest handling, no private data, no-store for guest errors, deployment revalidation for public HTML and year-long immutable caching only for fingerprinted assets.
- [x] Alternate identical paths on different hosts and verify no cache mixing, staging sitemap exclusion and noindex headers.

## Comments

`pnpm test:e2e` builds the public and help pages as static assets and starts the Astro guest renderer in local `workerd`. The local Worker routes `127.0.0.1` to the public assets and `localhost` to the guest renderer on the site port. Hosted builds read `PUBLIC_SITE_ORIGIN` and `PUBLIC_SHARE_ORIGIN` and require a separate HTTPS guest host. The Worker uses the request host for routing and leaves cache keys scoped to the request URL.

A staging-profile build with isolated loopback bindings returned 200 for public home and help and 404 on both hosts for the guest path, with the guest unavailable page served only on the share host. `X-Robots-Tag: noindex, nofollow` was present on each response. Neither host served `/sitemap-index.xml`. Hosted DNS, certificates and cache behavior are verified during [staging release](14-manual-release.md).
