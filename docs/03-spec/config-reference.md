# Configuration reference

Runtime configuration is versioned, edited through the admin interface, and validated with Zod on every read. Publishing settings needs no application redeploy. The inventory below describes the configuration surface. Exact field schemas are refined with each contract.

## Phase 2 configuration

- `@acme/config` owns shared schemas, validation and the explicit projection of public settings. Each app supplies its own environment inputs. Start with the existing port and URL settings and the API address needed by the workspace. Generated local URLs use IPv4 `127.0.0.1`. Deployment addresses come from their environment settings.
- Production is the default operating profile. Local development explicitly selects local settings and runs the real applications and services for the workflows implemented in that phase. Accounts use the actual Clerk integration with development credentials locally once Phase 6 delivers signup. Validate required settings in both environments and report failures with the setting name and a safe reason.
- Astro and Fastify read the same deployment-supplied product settings through the shared schemas. Fastify reads them at startup and Astro reads them at build. The workspace bootstrap returns only the app display name and the keys and labels of available artifact types. Pricing and subscription plans load separately when billing ships. Both bootstrap and `/healthz` run with Postgres absent.
- Phase 4 owns runtime publication and rollback. The subscription catalog joins runtime configuration with billing in Phase 7. It covers plan names, prices, currencies, intervals and allowances. Billing owns checkout and entitlements, and credentials come from Infisical. [Phase 2 plan](spec-plan.md#phase-2-shared-packages) · [Runtime publication](spec-plan.md#phase-4-api-foundation-and-runtime-configuration) · [Billing phase](spec-plan.md#phase-7-billing-credit-wallet-and-transactional-email)

- The shared UI stylesheet consumes the validated Authorship defaults for Light and Dark. Keep the public workspace bootstrap projection limited to the app name and available Artifact types. Runtime palette publication follows Phase 4. Account preference persistence follows the accounts workflow. [Design spec](../design.md)

## Top-level shape

| Key | Type | Purpose |
|---|---|---|
| `config.version` | integer | Schema version and migration target, distinct from the version of published settings used by a job |
| `product` | object | Product-wide settings such as the display name |
| `localization` | object | Interface language, supported artifact languages and regional formatting preferences |
| `artifacts.types` | array | Artifact type definitions and release availability |
| `imports` | array | Input channel, accepted formats and MIME types, size cap and unit, handler, and supported target artifact types |
| `exporters` | array | Output format and MIME type, enabled artifact types, runner and option schema |
| `themes` | array | Theme catalog |
| `layouts` | array | Layout catalog |
| `generation.prompts` | array | Prompt role, version and reference |
| `models` | array | Provider, model, role and limits |
| `runtime.limits` | object | File size, source count, text and conversion concurrency caps. V1 sets 500 pages per paginated source and 50 slides per deck. |
| `collaboration.comments` | object | Transport and poll interval |
| `share.roles` | array | Reusable role definitions. Password, expiry, guest downloads and analytics are settings on each artifact's share grant. |
| `auth` | object | Authentication adapter selection. V1 uses Clerk. |
| `storage` | object | Object storage adapter selection and lifecycle settings, including the 24-hour lifetime for temporary processing copies |
| `converter` | object | Endpoint and timeout for the existing Go converter, plus its rare Typst fallback |
| `runtime.host` | object | Hosting profile and concurrency limits. Render allocation and Node version are deployment settings. |
| `rateLimits` | array | Sliding windows per plan, user and public route in Upstash |
| `jobs` | object | Job runner limits, retry policy and progress-state TTL |
| `billing` | object | Dodo product IDs, plan labels and allowances, monthly and annual prices and intervals, eligible buyer countries, default and country-specific billing currencies, credit grant amounts and cadence, credit packs and expiry, and AI action prices |
| `ai` | object | Mastra workflow settings and model provider adapters |
| `media` | object | Stock-photo and generated-image adapters, source and licence capture |
| `stage` | object | Slide canvas dimensions and aspect-ratio variants |
| `observability` | object | Error, analytics, email and optional LLM-trace adapters |

## Rules

- Every read validates configuration. Invalid configuration blocks use rather than falling back to a default.
- Record the published configuration version when a generation job starts. Retries of unfinished work use the same recorded version. Publishing or rolling back settings applies to new jobs.
- Customer-facing navigation, creation controls and APIs expose only launched artifact types and capabilities. Paid plan entitlements control access to launched capabilities. Customer-cohort rollout controls are deferred.
- Type ids, labels, handlers, exporters and limits are never literals in business code.
- Set runtime limits within the Render service's allocation. Changes to the main process allocation follow the [hosting decision](../01-decisions/D-021-main-process-hosting.md).
- A user can choose the language of an individual artifact. The launch interface is English. Regional formatting preferences apply independently of both language settings.
- Admins can select among integrated providers for search, images and models without a redeploy. Credentials are managed through Infisical. A storage provider change that moves existing data requires a migration.
- Share roles define reusable permission rules. A grant applies to an individual artifact through its share link, and view analytics are recorded against that artifact's ID.
- Review new configuration keys against their individual decision records. Open settings from the archived configuration backlog are tracked in the decision log, §20.

Decision: [D-009](../01-decisions/D-009-config-driven-runtime.md).
