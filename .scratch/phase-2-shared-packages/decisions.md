# Phase 2 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 32. Phase 2 shared packages

- Keep the workspace bootstrap and process liveness independent of Neon. Run local development with explicitly supplied local settings and real services. Use Docker Postgres for persistent local workflows and the same database-generated IDs as staging. [Phase 2 gate](../../docs/roadmap.md#phase-2-shared-packages) · [Persistence](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage)
- Build one common Artifact lifecycle across the artifact types. Share links and export controls are common capabilities. Each artifact type supplies the formats it can export. Apply the existing publication and guest-access rules. [Artifact types](spec.md#artifact-types) · [Sharing](../phase-13-exports-publishing-and-comments/spec.md#sharing-comments-and-analytics)
- An artifact's type is fixed at creation. Each type supplies its own editor and viewer. An owner who wants a different type creates a new artifact. Use `contentId` in the workspace and guest routes for the type-specific content locator. [Artifact model](../phase-3-database-and-storage/spec.md#data-model-principles) · [Artifact routes](../phase-8-public-website-and-onboarding/spec.md#artifact-routes)
- Define ID contracts in Phase 2. Verify database-generated UUIDv7 IDs with the first real local Postgres insert in Phase 3. [Phase 3 gate](../../docs/roadmap.md#phase-3-database-and-storage)
- Adopt the Base UI variants of shadcn/ui, shadcn AI Elements patterns and Lucide icons. Use UI SDK behind `@acme/ui` for Resizable, Collapsible, Command, Menu, Context Menu, Drawer, Carousel and Select. The owner approved this on 2026-12-29, with a redesigned phone sheet for Menu and Select. [UI SDK migration](ui-sdk-migration-spec.md) [UI decision](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries)
- Approve eight new Phase 2 packages, including the dedicated `@acme/artifacts` and shared `@acme/config`, bringing the workspace package count to eleven. Each app supplies its own environment inputs to the shared configuration boundary. Implement the first useful contracts and behaviors, then extend them in their owning feature specs. Keep fixtures with their consumers. [Phase 2 package inventory](spec.md#phase-2-package-inventory)
- Build `@acme/db`, `@acme/auth`, `@acme/email` and `@acme/security` with the persistence, identity, transactional email and security workflows that need them. [Packages in later phases](spec.md#packages-in-later-phases)
- Use `127.0.0.1` for local URLs and environment-supplied addresses for deployed apps. Default to the production profile and select local settings explicitly. Local runs use real services and both profiles report invalid settings. Supply the app display name and artifact catalog to both Astro and Fastify through shared validation. Read settings at build or startup until runtime publication arrives in Phase 4. [Config package decisions](spec.md#config-package-decisions)
- Limit the Phase 2 workspace bootstrap to the app display name and available artifact types, with a key and label for each. Load pricing and subscription plans separately when billing ships. [Configuration reference](../phase-4-api-foundation-and-runtime-configuration/spec.md#phase-2-and-phase-4-configuration)
- Use better-result for typed results in `@acme/errors`, Zod for boundary validation, oRPC for typed public errors, Fastify for request context and Pino for structured logs. Lectern defines its own error vocabulary and public response fields. [Error handling stack](spec.md#error-handling-stack)
- Show approved English error messages and actionable recovery in the UI. Keep internal diagnostics server-side and correlate API failures by request ID. Allow up to four automatic retries for transient outbound GET failures within the shared deadline. [Error handling and recovery](../phase-4-api-foundation-and-runtime-configuration/spec.md#error-handling-and-recovery)
- Phase 2 `@acme/http` supports JSON and empty `204` responses. Provider adapters supply Zod response schemas. `safeFetch` returns typed transport failures without raw provider messages. Add streaming and file transfers with their first consumers. [Outbound HTTP scope](spec.md#outbound-http)
- Use a validated workspace API origin and restrict cross-origin access to the configured workspace origin. Generate internal OpenAPI as a build artifact and verify its workspace operation and error schema in CI. Keep workspace settings input-free and verify malformed input using a test-only procedure in the real stack. [Workspace API contract](spec.md#workspace-api-contract)
- Start `@acme/ids` with distinct user, tenant, organization and artifact types and UUIDv7 validators. Test parsing and type separation in Phase 2. Keep provider and request IDs in their owning boundaries and verify Postgres-generated IDs in Phase 3. [Domain IDs](spec.md#domain-ids)
- Evaluate authorization by action and trusted server context, with denial by default. Test owner and guest cases in Phase 2, then verify enforcement with the real integrations. Keep typed denial reasons internal and return the same public unavailable response for private and missing artifacts. [Authorization](spec.md#authorization)
- Phase 2 defines shared Artifact and revision contracts and tests stable identity, fixed type, and saved versus published revision behavior. Spec 14 adds opt-in Live updates for successfully saved edits. Manual publication stays the default, and open guest viewers refresh automatically in either mode. [Artifact contracts](spec.md#artifact-contracts) · [Publishing](../phase-13-exports-publishing-and-comments/spec.md#publishing)
- Keep one shared set of shadcn/Base UI controls, tokens, styles, and icons in `@acme/ui`. Astro/Starlight and the React workspace reuse those assets where applicable. Verify shared interactions in Storybook and workspace recovery in Playwright with Fastify and no Postgres. [UI reuse](spec.md#ui-reuse)
- Include the full official shadcn/ui component catalog in Phase 2 using the Base UI configuration. Preserve the full Button API and use the official compositions for recipe entries. [UI reuse](spec.md#ui-reuse)
- Adopt Authorship as Lectern's app theme. Support Light and Dark with `system` as the default preference. Use one shared `@acme/ui` stylesheet with semantic colors supplied by `@acme/config`. Use Slate for `--chart-2` and Warm Taupe for `--chart-3` in app charts. Slide and export charts use deck-theme tokens. [Design spec](../../docs/design.md)

## D-002 — Four artifact types

- **Grade:** C — confirmed in grilling round 1
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §1 and §16
- **Status:** accepted

### Decision

Phase one releases **Slides** as the sole artifact type. Docs, Sheets and Markdown are planned for later releases. Each type has its own editor and export set, and the enabled type list is configurable.

### Consequences

Define shared SaaS capabilities across the planned artifact types before specifying artifact-specific workflows. Phase one enables Slides and its approved export set, including deck PDF under D-008. A standalone PDF offering remains deferred. Sites and Design remain outside the artifact scope.

## D-004 — No Design artifact type

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §4
- **Status:** accepted

### Decision

The Design artifact type and its artboard canvas are excluded. Themes and layouts remain available as configurable data so generated output can be visually strong.

### Consequences

Theme and layout catalogs are configuration, not a separate editor surface. Design tooling from the research set is not part of the product.

## D-020 — Frontend frameworks

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 24, 27; D-015; techstack research set
- **Status:** accepted

### Decision

Astro with Starlight serves marketing and documentation. Astro also serves the public share viewer at the Cloudflare edge. Vite plus React serves the chat, artifact panel, editor and dashboard. Both frontends use static assets on Cloudflare, with request-time execution for the viewer within the platform's CPU limit. [Page map](../phase-8-public-website-and-onboarding/spec.md#lectern-page-map)

Use A2UI in chat for AI-led clarification and to resolve conflicting brand kit and template locks before generation. The frontend renders questions using its supported component catalog and sends structured answers to the agent. The agent uses the request and answers to build the final outline. The canonical artifact model owns saved content and revisions. [Creation spec](../../docs/product.md#creating-a-deck) · [A2UI protocol](https://a2ui.org/concepts/actions-and-functions/)

### Consequences

Frontends are not a separate service and do not hold a database connection. The editor is never indexed. Next.js, React Router data mode and a native mobile app are not in v1.
