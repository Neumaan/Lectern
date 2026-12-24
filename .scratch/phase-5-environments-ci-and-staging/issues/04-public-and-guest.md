# 04. Serve public and guest routes independently

Status: ready-for-agent

**What to build** — A visitor can open static pages and a guest can open the unavailable state without crossing into the private workspace.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [ ] Run the built Astro surfaces in the Workers runtime with isolated bindings. Verify direct visits and refreshes on the public, help and guest routes.
- [ ] Confirm request-time guest handling, no private data, no-store for guest errors, deployment revalidation for public HTML and year-long immutable caching only for fingerprinted assets.
- [ ] Alternate identical paths on different hosts and verify no cache mixing, staging sitemap exclusion and noindex headers.

## Comments
