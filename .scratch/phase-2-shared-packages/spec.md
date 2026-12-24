[Phase decisions](decisions.md) · [Roadmap](../../docs/roadmap.md)

# Phase 2 Shared Packages

Status: done

The shared packages and shell integration are implemented. The built-stack and Storybook evidence is recorded in [Testing](../../docs/testing.md#phase-2-shared-packages).

## Phase work

1. Use `@acme/config` for shared Zod validation and the explicit browser-safe settings projection. Each app supplies its own environment inputs. Set up typed errors and structured logging with redaction. Keep secrets on the server.
2. Add the shared ID types, the common artifact contract, permission and HTTP boundaries, and deterministic fixtures and approved third-party fakes. Use the existing package contracts, including `@acme/logger`, `@acme/http`, `@acme/authz` and `@acme/ids`. Define the artifact's stable identity and fixed type key independently of its type-specific content. [Artifact model](../phase-3-database-and-storage/spec.md#data-model-principles)
3. Add `@acme/api-contract` with a typed workspace bootstrap, generated client types and internal OpenAPI. Connect the workspace to Fastify through that contract. Read bootstrap settings from validated deployment configuration so both workspace bootstrap and process liveness leave Neon idle.
4. Give the public and workspace shells one shared Authorship stylesheet with Light and Dark modes. Include the full shadcn/ui Base UI catalog and recipes, with Storybook coverage and real shell integration. [Design spec](../../docs/design.md) · [Shared UI scope](#ui-reuse)

## Problem Statement

Lectern's public site, workspace and API have working shells. The workspace cannot yet load validated product settings from Fastify through a shared typed contract. Upcoming features also need a common Artifact lifecycle, access rules, error recovery and a consistent interface across the app shells. Without shared modules, each feature would have to interpret those contracts independently.

## Solution

Open the workspace using validated public settings from Fastify with Postgres absent. Give users a recoverable error when settings are unavailable. Establish shared modules for Artifact revisions, access, provider requests and the Authorship design system so later features can use the same rules and controls.

## User Stories

1. As a workspace user, I want to see the configured app name on startup so that I recognize the product.
2. As a workspace user, I want to see the available Artifact types so that I know what the current release supports.
3. As a workspace user, I want startup to work when Postgres is absent so that I can open the shell before persistence is available.
4. As a workspace user, I want plain English recovery guidance and a Retry action so that I can recover from a failed settings request.
5. As a support engineer, I want error responses and logs to share a request ID so that I can investigate a report.
6. As an operator, I want invalid settings to stop startup with safe diagnostics so that I can correct deployment configuration without exposing values.
7. As a developer, I want Astro and Fastify to validate the same product settings so that the shells agree about the product.
8. As an API maintainer, I want a typed client and generated internal OpenAPI so that the browser and server share one contract.
9. As a provider integration developer, I want validated JSON and empty responses represented consistently so that workflows can handle upstream results safely.
10. As a workspace user, I want transient provider requests to retry within a bounded deadline so that a temporary failure can recover without an indefinite wait.
11. As a developer, I want user, tenant, organization and Artifact IDs to be distinct so that I cannot accidentally pass one where another is required.
12. As an Account owner, I want an Artifact to keep its identity and type across saved revisions so that links and revision history stay coherent.
13. As an Account owner, I want saving a revision to preserve the Published revision under manual publishing so that I control what Guests see.
14. As a Guest, I want my actions to follow the Share grant so that I can view, comment or download when permitted.
15. As an Account owner, I want cross-tenant and revoked access denied so that private Artifacts and their contents stay protected.
16. As a workspace user, I want Light and Dark modes to follow my system preference by default so that Lectern is readable on first visit.
17. As a keyboard user, I want visible focus and operable shared controls so that I can navigate and recover without a pointer.
18. As a user who prefers reduced motion, I want controls and feedback to respect my preference so that I can use the workspace comfortably.
19. As a maintainer, I want the Authorship palette to be centrally configurable so that a palette change reaches both app shells.
20. As an Account owner, I want Deck themes to govern slides and exports so that changing app appearance does not recolor my work.
21. As a frontend developer, I want the full Base UI catalog and its recipes demonstrated in Storybook so that I can reuse verified controls.

## Implementation Decisions

### Confirmed scope

- Prove the typed browser-to-Fastify path with a workspace bootstrap that returns an explicit projection of validated public settings. Keep bootstrap and `/healthz` independent of Postgres, including any connection or readiness query. Exercise the real built stack with the database absent. Generate the internal OpenAPI document from the shared contract. [Phase 2](../../docs/roadmap.md#phase-2-shared-packages)
- Use explicit, validated local settings. Run real local application services and use Docker Postgres for workflows that persist data. Phase 2 defines typed ID contracts. Phase 3 verifies that a real local insert returns a database-generated UUIDv7 using the same migration defaults as hosted Postgres. Test fixtures and approved boundary fakes belong in tests. [Phase 3](../../docs/roadmap.md#phase-3-database-and-storage) · [Test environments](../../docs/testing.md#test-environments-and-provider-boundaries)
- Build the common Artifact lifecycle once. An artifact is one saved item with a stable identity and a type fixed at creation. Keep revision history, publishing, share controls and the export entry point common. Each type supplies its own content model, editor, viewer and file exporters. A Slides deck is one artifact. An owner who wants a Docs artifact creates a new document with its own identity and history. The saved type key selects the editor or viewer. The route's `contentId` selects content within the artifact. [Glossary](../../GLOSSARY.md) · [Artifact routes](../phase-8-public-website-and-onboarding/spec.md#artifact-routes) · [Export decision](../phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type)
- Carry forward the existing guest policy. Guests see the published revision and may comment or download when the grant permits it. Chat history, original uploads, speaker notes and structured citation details stay private. Owner exports use the selected saved revision. Guest downloads use the published revision. [Sharing and comments](../phase-13-exports-publishing-and-comments/spec.md#sharing-comments-and-analytics) · [Export decision](../phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type)

### Phase 2 package inventory

The checkout has three packages. `@acme/logger` is the existing application logging package. `@acme/local-stack` supports the local launcher and app settings. `@acme/example` is the contributor template.

| Approved new package | First responsibility |
|---|---|
| `@acme/config` | Own shared schemas, settings validation and the explicit browser-safe projection. Each app supplies its own environment inputs. |
| `@acme/errors` | Own Lectern's shared error vocabulary and use better-result for typed results. The API contract describes the public error payload. |
| `@acme/http` | Own bounded outbound requests and transport policy. |
| `@acme/api-contract` | Own the workspace-to-API contract, typed client and internal OpenAPI. |
| `@acme/ids` | Validate and distinguish domain IDs. Persisted records receive their IDs from Postgres in Phase 3 and later. |
| `@acme/authz` | Evaluate permission policy against trusted identity and access context. |
| `@acme/artifacts` | Own the common artifact contract, fixed type key and shared lifecycle rules. Each type supplies its own content and editor. |
| `@acme/ui` | Own shared tokens, components and their interaction tests. |

Phase 2 adds eight packages, bringing the checkout to eleven including the local-stack utility and contributor template.

Implement each Phase 2 package to the depth required by its first consumer or a meaningful contract test. The typed bootstrap and existing shells exercise the relevant packages in the real stack. Test outbound HTTP against a local server. Keep the oRPC client responsible for workspace-to-Fastify requests and `@acme/http` responsible for outbound provider requests. Feature specs extend the packages as their workflows arrive.

Keep fixtures with their consumers and approved boundary fakes in `tests/fakes/`. Extract a test package when multiple packages need the same test API.

### Packages in later phases

| Package | Owning work |
|---|---|
| `@acme/db` | Phase 3 and Spec 19. Own tenant-scoped persistence, migrations and database-generated IDs. |
| `@acme/auth` | Phase 6 and Spec 4. Own Clerk integration, sessions and the mapping to internal identities. |
| `@acme/email` | Phase 7 and Spec 25. Own transactional email through Brevo, starting with the first notice. |
| `@acme/security` | Spec 22. Start with the first reusable defensive control needed by a real workflow. Source intake uses its specialist URL handling under Spec 8. |

The error package is part of the Phase 2 count. Storage, rate limiting and other provider boundaries follow their owning specs as they gain consumers.

[Package layout](../../packages/README.md) · [Phase 1 package boundaries](../phase-1-monorepo-and-quality-baseline/spec.md#4-package-architecture-and-responsibilities) · [Monorepo decision](../phase-1-monorepo-and-quality-baseline/decisions.md#d-019--monorepo-and-package-manager)

### Config package decisions

- Validate the existing app port and URL inputs plus the workspace API address. Generate local URLs with IPv4 `127.0.0.1`. Supply deployment URLs through environment settings.
- Default to the production profile. The local launcher selects the local profile explicitly. Both profiles use real services for implemented workflows and report invalid settings with safe diagnostics. Local signup uses the real development identity service when accounts land in Phase 6.
- Read one deployment-supplied product settings source for the Astro build and Fastify startup. It supplies the app display name and the artifact catalog's stable keys, labels and release availability. Phase 4 owns publication and rollback. The subscription catalog joins runtime configuration in Phase 7.
- The workspace's initial typed request returns only the configured app display name and available artifact types, with a stable key and display label for each type. It works without connecting to Postgres. Pricing and subscription plans load separately when billing ships. [Configuration reference](../phase-4-api-foundation-and-runtime-configuration/spec.md#phase-2-and-phase-4-configuration)

### Error handling stack

- Use better-result for typed results and composition in `@acme/errors`. Stable application error codes and data remain part of Lectern's own contract.
- Use Zod for boundary validation. Use oRPC in `@acme/api-contract` to declare and transport typed public errors. Fastify supplies request context and the request ID. Use Pino through the existing `@acme/logger` for structured diagnostics and redaction.
- The first real API flow should verify that the public error payload includes only approved fields and that its request ID matches the corresponding structured log. Verify better-result composition against the workspace's TypeScript and build settings during implementation.

[Error handling and recovery requirements](../phase-4-api-foundation-and-runtime-configuration/spec.md#error-handling-and-recovery) · [Errors research](errors-research.md#phase-2-research-for-acmeerrors) · [Quality decision](../phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness) · [API contract decision](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary)

### Outbound HTTP

- Build `safeFetch` on `ky` in `@acme/http`. Phase 2 supports typed JSON requests and responses plus empty `204` responses. Add streaming and file transfers with their first consumers.
- Each provider adapter supplies the Zod schema for a JSON response. `safeFetch` parses and validates the response before returning typed data. Invalid JSON and schema mismatches are permanent failures.
- Use the shared typed result for cancellation, deadline expiry, connection failure, upstream rejection, and invalid response. Include the upstream HTTP status when available. Exclude raw provider bodies and exception messages from the shared error. The calling workflow chooses the user-facing English message.
- Verify the wrapper against a real local HTTP server. Cover valid and invalid JSON, empty responses, typed failures, and the existing retry and deadline acceptance cases.

[Retry policy and acceptance criteria](../phase-4-api-foundation-and-runtime-configuration/spec.md#retry-policy) · [Transport decision](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary)

### Workspace API contract

- Use an environment-supplied, validated API origin for the oRPC browser client. Local URLs use `127.0.0.1`. Where the workspace and API use separate origins, Fastify allows cross-origin requests from the configured workspace origin.
- Generate internal OpenAPI from the shared oRPC/Zod contract as a build artifact. Verify in CI that it describes the workspace settings operation and its public error schema. Keep the artifact available to developers without a public documentation route.
- The workspace settings procedure takes no input. Exercise malformed input with a test-only procedure that declares a Zod input and runs through the real Fastify/oRPC stack. Verify safe English error copy and that the response request ID matches the structured log.
- Phase 4 builds the reusable request context, webhook and event foundations. Spec 20 owns these contracts as feature endpoints, provider integrations and recovery workflows arrive.

[Phase 4](../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) · [Spec 20](../phase-4-api-foundation-and-runtime-configuration/spec.md#spec-20-internal-api-events-and-provider-contracts)

### Domain IDs

- Define distinct TypeScript types and Zod validators for `UserId`, `TenantId`, `OrgId`, and `ArtifactId`. Parse UUIDv7 at runtime for each of these internal IDs. Add chat, revision, and type-specific content IDs when their contracts need them.
- Keep external provider identifiers in their integration boundaries and request identifiers in the request context. Resolve provider identity to internal IDs on the server when auth is wired.
- Use fixed fixtures to prove that valid UUIDv7 values parse and that malformed values and UUIDs of other versions fail. Add compile-time coverage that demonstrates the domain types cannot be interchanged. Phase 3 verifies persisted ID creation using a real insert and the Postgres `uuidv7()` default.

[Tenant data and storage contracts](../phase-3-database-and-storage/spec.md#spec-19-tenant-data-and-storage-contracts)

### Authorization

- Evaluate a specific action against trusted server context for the actor, artifact ownership and tenant, and any applicable grant or paid entitlement. Deny by default when the required context is missing.
- Use deterministic policy tests for paid owner editing, expired owner viewing and revocation, cross-tenant owner denial, guest view/comment/download permissions, and expired or revoked grants. Verify enforcement through real workflows when account, billing, and sharing integrations land.
- Return typed internal denial reasons. The API maps them to approved English copy and uses the same unavailable response for a private artifact and a missing artifact.

[Billing rules](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [Guest grants](../phase-13-exports-publishing-and-comments/spec.md#sharing-comments-and-analytics) · [Security](../phase-6-accounts-and-access/spec.md#security-rules)

### Artifact contracts

- Define the shared Artifact and revision contracts with stable artifact identity, owner, originating chat, title and a type fixed at creation. Distinguish the current saved revision from the published revision.
- Test that revisions preserve artifact identity and type, and saving alone leaves the published revision unchanged under the default sharing policy. Each type supplies its own content schema, editor, viewer and exporters. Persistence and product workflows arrive in their owning specs.
- Spec 14 owns opt-in Live updates. Guests with a valid grant see newly published revisions promptly without reloading. When Live updates is enabled, successful saves are published after a short delay. Manual publishing is the default.

[Artifact data model](../phase-3-database-and-storage/spec.md#data-model-principles) · [Publishing](../phase-13-exports-publishing-and-comments/spec.md#publishing)

### UI reuse

- Include the full official shadcn/ui All Components catalog in Phase 2 for the Base UI configuration. Use the upstream source for registry components and the documented compositions for recipe entries. Preserve the full Button API, including all six variants and eight sizes.
- Use shadcn/ui's Base UI component source for common controls. Keep one canonical copy in `@acme/ui`, with Lectern styling and variants applied through shared tokens. Compose product-specific screens and behaviors from those controls.
- Share tokens, styles, icons, and compatible components across the React workspace and public Astro/Starlight site. Astro pages can consume the token stylesheet directly and use the same shared React components in islands where a control needs client-side interaction.
- Use Authorship for both shells. Keep Light and Dark semantic tokens in one shared stylesheet fed by validated UI configuration. Default to the system color scheme. Slate and Warm Taupe are app chart series two and three. Deck themes own slide and export colors. Phase 2 consumes theme defaults, Phase 4 owns runtime configuration publication, and account preference persistence follows the accounts workflow. [Design spec](../../docs/design.md)
- Verify shared controls in Storybook for keyboard activation, visible focus, and accessible status feedback. Use Playwright with the real workspace and Fastify to verify recovery through **Retry** with Postgres absent. Spec 15 extends coverage to later surfaces.

Use the selected upstream registry version to fix the implementation inventory. Provide Storybook coverage for the shared catalog, including recipes, and use real application workflows to verify the integration. AI Elements and community registry items follow their existing workflow scope. [Official catalog and Button research](ui-research.md#shadcnui-base-ui-button-research)

| Surface | Reuse when the workflow arrives |
|---|---|
| Workspace controls and states | shadcn/ui Base UI variants for buttons, forms, menus, dialogs, sheets, feedback and layout. Use Lucide for icons and Storybook for shared state and interaction coverage. |
| Chat and source intake | shadcn AI Elements Chat, Message, Prompt Input and Suggestion patterns. Use Attachment for files, Sources and Inline Citation for sourced output, and Questionnaire as a candidate renderer for structured clarification. |
| Review and generation | Confirmation for approval, Plan for outline or stage summaries, and Queue and Task for real progress. Render product workflow state and approved actions through those components. |
| Transport and streaming | Vercel AI SDK UI for chat messages and streams. Keep Lectern's artifact and revision model as the source of saved content. |

[UI decision](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries) · [shadcn/ui AI Elements](https://ui.shadcn.com/docs/ai-elements) · [shadcn/ui components](https://ui.shadcn.com/docs/components) · [AI SDK UI](https://ai-sdk.dev/docs/ai-sdk-ui/overview) · [UI SDK React components](https://ui-sdk.dev/docs/react/components) · [Lucide](https://lucide.dev/icons/)

### UI SDK candidates

| Workflow | Documented reuse |
|---|---|
| Slides canvas and future UI design canvas | Use the Slides canvas for the first evaluation. Check pan, zoom and coordinate conversion with `createViewport`, multi-select and box selection with `createSelection` and `createLasso`, and bounded, snapping transforms with `createMove` and `createResize`. [Viewport](https://ui-sdk.dev/docs/core/behaviors/create-viewport) · [Move](https://ui-sdk.dev/docs/core/behaviors/create-move) · [Resize](https://ui-sdk.dev/docs/core/behaviors/create-resize) · [Lasso](https://ui-sdk.dev/docs/core/behaviors/create-lasso) |
| Slide ordering and media controls | Evaluate pointer and keyboard reordering for slide thumbnails and layers. Use the documented Image Cropper and Color Picker where they fit. [Reorder](https://ui-sdk.dev/docs/core/behaviors/create-reorder) · [Image Cropper](https://ui-sdk.dev/docs/react/components/image-cropper) · [Color Picker](https://ui-sdk.dev/docs/react/components/color-picker) |
| Docs and shared editor UI | Evaluate Tree for outlines, Toolbar for grouped editor actions, and Resizable for split panes where it adds needed behavior. Use existing shadcn/Base UI controls for common workspace interactions. [Tree](https://ui-sdk.dev/docs/react/components/tree) · [Toolbar](https://ui-sdk.dev/docs/react/components/toolbar) · [Resizable](https://ui-sdk.dev/docs/react/components/resizable) |
| Sheets and connected diagrams | Explore cell range selection and keyboard grid focus for Sheets, and port connections if a diagram workflow needs them. [Cell range](https://ui-sdk.dev/docs/core/behaviors/create-cell-range) · [Grid focus](https://ui-sdk.dev/docs/core/behaviors/create-grid-focus) · [Connect](https://ui-sdk.dev/docs/core/behaviors/create-connect) |

The published SDK is in beta. Verify the real Slides interaction before selecting it over overlapping transform behavior. Check touch and keyboard handling, model coordinates after zoom, selection, rotation, grouping and one undo per gesture. The canvas behavior feeds editor commands. Lectern's type-specific model remains the source for saved revisions, presentation, publishing and export. [UI SDK React components](https://ui-sdk.dev/docs/react/components) · [Editor phase](../../docs/roadmap.md#phase-12-editor-presenter-and-fidelity)

## Testing Decisions

Use one failing behavioral test, the smallest passing change, then the next vertical slice. Assert specific visible outcomes or public result values. Keep test fixtures deterministic and reuse the real workspace, Fastify and Astro processes for integration. Existing Playwright liveness and shell smoke tests and Fastify lifecycle tests provide starting points.

| Approved test seam | Behavior covered | Coverage supplied elsewhere |
|---|---|---|
| Built workspace and Fastify, with Postgres absent | Configured name and catalog, liveness, startup validation, typed errors, safe Retry and request correlation. Inspect generated OpenAPI against the same contract. | Persistence and live provider workflows belong to later phases. |
| Public `safeFetch` interface with a local HTTP server | JSON validation, empty response, typed failures, cancellation, retry counts and shared deadline. | Provider-specific behavior belongs to each integration. |
| Public ID, Artifact and authorization interfaces | UUIDv7 parsing and type separation, fixed identity and type, saved versus published revision behavior, owner and Guest policy. | Phase 3 verifies generated IDs and later features verify enforcement through their real entries. |
| Shared controls in Storybook and both built shells in Playwright | Catalog coverage, keyboard and focus, safe status feedback, Light and Dark, system preference, reduced motion and token application. | Feature-specific flows extend coverage when they ship. |

Before closing Phase 2, run the real-stack browser suite, `pnpm check`, `pnpm knip`, `pnpm dup` and `pnpm deps:check`. Record the evidence and any implementation omissions in the PR.

## Out of Scope

- Database persistence, database-generated IDs, tenant-scoped queries, sessions and billing integrations follow their owning phases.
- Runtime admin publication and rollback and saved account preferences follow their owning workflows.
- Live updates, Artifact editors, publishing and export workflows, production provider calls, streaming and file transfer arrive with their first consumers.
- Evaluating the UI SDK for the Slides canvas belongs to the editor phase.

## Further Notes

The current `pnpm check` stops at line-limit violations in two review prototypes. Phase 1 also records upstream Astro declaration errors. Address the baseline without weakening gates before treating Phase 2 as verified. [Baseline verification](../../docs/archive/research/wiki/phase-1-local-verification.md)

## Implementation Tickets

| Ticket | Blocked by | Demonstration |
|---|---|---|
| [01. Restore the quality baseline](issues/01-restore-quality-baseline.md#01-restore-the-quality-baseline) | None | Root checks run with their existing thresholds. Record the prototype and declaration outcomes. |
| [02. Open the workspace with validated settings](issues/02-open-workspace-with-validated-settings.md#02-open-the-workspace-with-validated-settings) | 01 | The built browser shows the configured name and available Artifact types, and Fastify reports liveness with Postgres absent. Invalid required settings fail startup safely. |
| [03. Recover from a settings failure](issues/03-recover-from-settings-failure.md#03-recover-from-a-settings-failure) | 02 | The workspace recovers via Retry. The real Fastify response and corresponding log share a request ID. Generated OpenAPI describes the settings and public error contracts. |
| [04. Handle provider responses and retries](issues/04-handle-provider-responses-and-retries.md#04-handle-provider-responses-and-retries) | 03 | The public transport accepts validated JSON and empty responses, reports typed failures and respects cancellation, retry budget and deadline against a local HTTP server. |
| [05. Preserve Artifact identity across revisions](issues/05-preserve-artifact-identity-across-revisions.md#05-preserve-artifact-identity-across-revisions) | 01 | Valid UUIDv7 IDs parse, domain ID types stay distinct, and saving a revision preserves identity, type and the manually Published revision. |
| [06. Apply owner and Guest access policy](issues/06-apply-owner-and-guest-access-policy.md#06-apply-owner-and-guest-access-policy) | 05 | Paid and expired owner rules, cross-tenant denial, and valid, expired and revoked Share grants yield the expected decisions through the public policy interface. |
| [07. Apply Authorship to both app shells](issues/07-apply-authorship-to-both-app-shells.md#07-apply-authorship-to-both-app-shells) | 02 | Both shells resolve the system theme and use the shared tokens. Storybook and browser checks cover keyboard focus, readable text and reduced motion. |
| [08. Complete shared controls and forms](issues/08-complete-shared-controls-and-forms.md#08-complete-shared-controls-and-forms) | 07 | Storybook demonstrates input, choice and action controls, including the full Button interface and Button Group. |
| [09. Complete shared overlays and feedback](issues/09-complete-shared-overlays-and-feedback.md#09-complete-shared-overlays-and-feedback) | 07 | Storybook demonstrates overlay, dialog and status controls with keyboard dismissal, focus management and accessible announcements where applicable. |
| [10. Complete shared data, navigation and recipes](issues/10-complete-shared-data-navigation-and-recipes.md#10-complete-shared-data-navigation-and-recipes) | 07 | Storybook demonstrates remaining catalog entries and official compositions, with the combined inventory checked against the selected registry version. |

Verify the final Phase 2 gate after all slices land. Use the baseline ticket for pre-existing check failures and keep delivery evidence with each slice.

## Spec 15. Design system and accessibility

**Depends on.** Spec 1.

**Covers.** Specify shared tokens, components and route states across app, guest and staff surfaces. Cover responsive layouts, keyboard and screen-reader flow, visible focus, reduced motion, error recovery and English UI copy. Deck languages and editor text direction are covered with specs 11–13. [UI decision](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries) · [Launch browser matrix](../../docs/testing.md#launch-browsers)

**Related sources.** [Authorship design tokens](../../docs/design.md) · [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Device and accessibility decisions · Q105](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Browser coverage · Q37](../../docs/archive/research/early-grilling.md#index-round-5-decisions) · [Shared components and Authorship](decisions.md#32-phase-2-shared-packages) · [D-020](decisions.md#d-020--frontend-frameworks)

**Done when.** Key actions can be completed with keyboard, pointer and touch. Loading, empty and error states are understandable, and editor and guest surfaces pass the agreed browser checks.

**Open or to verify.** Extend the shared visual tokens and the shell accessibility and responsive fixtures as account, onboarding, editor and guest workflows arrive.

## Artifact types

The enabled type list is configuration. Phase one releases Slides and every output in its row. Other rows describe later releases.

An artifact's type is selected at creation and stays fixed. Each type has its own content model, editor, viewer and file exporters. The artifact lifecycle supplies identity, revision history, publishing and share links across types. An owner who wants a different type creates a new artifact.

| Type | Release | Planned exports |
|---|---|---|
| Slides | Phase one | Editable PPTX, whole-deck PDF, per-slide PNG, standalone HTML, share link with guest comments |
| Docs | Later | DOCX, PDF, Markdown, HTML, share link |
| Sheets | Later | XLSX, CSV, PDF, share link |
| Markdown | Later | `.md`, PDF, HTML, share link |

PDF is produced by an exporter; it is not a type. Design artifacts, sites and a PDF editor are excluded.

Slides use a JSON index plus one restricted-HTML file per slide, with shared theme CSS. The allowed HTML and CSS subset is configuration pending further drilling.

Decisions: [D-002](decisions.md#d-002--four-artifact-types), [D-003](../phase-0-scope-and-readiness/decisions.md#d-003--pdf-is-an-export-format), [D-004](decisions.md#d-004--no-design-artifact-type), [D-008](../phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type), [D-017](../phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index).
