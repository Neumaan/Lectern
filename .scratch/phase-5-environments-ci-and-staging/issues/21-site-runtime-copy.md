# 21. Apply published copy to the guest page, Worker 404 and site titles

Status: ready-for-agent

**What to build** — A published copy change reaches the guest unavailable page, the site Worker's unrouted 404 and every public site title without a rebuild, as stack rules section 4 requires for runtime business settings.

**Blocked by** — None in code. The API-origin binding changes `apps/site/cloudflare.config.ts`, which WS-6 of the [config audit](../config-audit.md) owns, so land it after WS-6 or inside it.

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load)

- [x] The guest unavailable page and the Worker's unrouted 404 read the published copy and localization at request time, and fall back to the build's values (D-038) when the read fails or times out. Give the Worker the API origin as a binding in `apps/site/cloudflare.config.ts`, read it in `loadSiteWorkerEnv`, and make the read with `safeFetch` within the deployment's HTTP deadline and one attempt. Guest responses stay `no-store` and expose no artifact data.
- [x] The public site follows `copy.titleTemplate`. Starlight formats every title as `<page> | <app name>` with its `titleDelimiter`, and `RuntimeHead.astro` (`applyDocumentTitle`) finds the page part by splitting on `" | "`, so a published template such as `{appName}: {heading}` is ignored at build and at runtime. Render the build's title and the runtime title with `formatCopy(copy.titleTemplate, …)`.
- [x] The Starlight skip link and the next and previous page links follow the published `navigation.skipToContentLabel`, `uiLabels.next` and `uiLabels.previous` at runtime, as the rest of the copy does. The build already renders them from the copy, but Starlight writes them without the `data-config-*` hooks that RuntimeHead updates.
- [x] A test changes each published value and sees it rendered: the built guest Worker against a running API, and the built site's title in a browser before and after a publish.

## Comments

On 2026-12-27, the WS-2 review of the config audit deferred these items. WS-2 renders the guest page and Worker 404 from the build's settings, and the site's titles from the build's copy with Starlight's fixed format. See [D-038](../decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load).

Related finding from WS-2: with a locale configured, Starlight translates its own UI strings into it. The skip link, the next and previous page links and the 404 text now come from the copy at build time. The published values do not reach them at runtime, because Starlight renders them without the `data-config-*` hooks that RuntimeHead updates. The theme select ("Select theme", "Dark", "Light", "Auto") has no copy keys and stays Starlight's translation.

On 2026-12-27, the guest Worker implementation landed separately from the public site implementation to keep each change under 400 lines. The Worker reads the public copy with one attempt within its configured HTTP deadline and uses build values on failed reads. RuntimeHead builds titles from the template and applies the published template and link labels after load.

The localized Astro build exercises title rendering and the native Markdown dependency. The built-stack settings test publishes guest copy, a title template and navigation labels through the real API and checks the resulting guest response and browser. A unit test covers both pagination directions.
