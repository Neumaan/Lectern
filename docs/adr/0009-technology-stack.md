# ADR 0009 — Technology stack and runtime boundaries

## Context

Eight research files under the `techstack` name proposed mutually incompatible stacks: a Python FastAPI service, a BullMQ worker and Gotenberg container; a four-service Render deployment; Next.js and React Router; Clerk and Better Auth; Inngest and Redis; one JSON deck document instead of the settled per-slide HTML format; and Google Slides export. The user settled the conflicts in a grilling round and asked for the whole language, framework, package-manager and library surface to be recorded with the conflicts resolved.

## Decision

- Language and runtime: TypeScript 7 only, on Node.js 26 LTS (D-015, D-018).
- Release scope: Slides in phase one, with product branding defined in runtime configuration (D-001, D-002).
- Workspace: one pnpm repository with Turborepo and buildless internal `.ts` packages (D-019).
- Frontends: Astro with Starlight for marketing and docs, Astro at the Cloudflare edge for the share viewer, and Vite with React for chat, artifact panel and editor. A2UI handles clarification and brand or template conflicts in chat (D-020).
- Main process: one Render service at 512 MB, separate from the converter's 512 MB allocation (D-021).
- API: Fastify with oRPC and Zod; one typed contract; time-limited outbound HTTP (D-022).
- Data: Neon Postgres 18 with Drizzle and `node-postgres`, `uuidv7()` keys, Cloudflare R2 for files (D-023).
- Auth: Clerk behind a swappable adapter, internal user id authoritative (D-024).
- Billing: Dodo Payments with our own Postgres credit ledger (D-025).
- Jobs: in the main process, with Upstash Redis for rate limits, progress and view counters; Mastra for AI workflows; no Inngest (D-026).
- Editor: shadcn/ui with Base UI, UI SDK for [selected controls](../../.scratch/phase-2-shared-packages/ui-sdk-migration-spec.md), Tailwind v4, Lucide, TanStack Router and Query, Zustand with Immer, XState, Tiptap, react-moveable, Recharts (D-027).
- Exports: browser PptxGenJS for PPTX (D-028); the existing Go converter ("Gogonbutter") for PDF, with Typst as a secondary fallback (D-029).
- Configuration: 1920 by 1080 stage default (D-030), model and provider choices from runtime config (D-033), Pexels then Unsplash for stock photos.
- The detailed mechanics are in [tech-stack.md](../tech-stack.md).
- Operations: Brevo over HTTP, Sentry, hosted PostHog, and optional Langfuse as a separate API service (D-031). The [quality decision](../../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness) defines the current local mutation and pull request checks.

## Consequences

The Slides execution path keeps the two-process limit of D-011 and browser-first rendering of D-010. Optional external trace collection stays outside that execution path. Hard-coding a provider, model, plan, limit or exporter is a violation of D-009. Swapping Clerk for Better Auth, or Langfuse for another telemetry adapter, is an adapter and configuration change.

## Alternatives

Rejected for the app deployment: separate Python document service, four Render services, BullMQ with Render Redis, Inngest, and running Chromium in the main process. The external converter declares its own engines and dependencies in D-016. Other rejected alternatives include Next.js, React Router data mode, Google Slides export, one JSON deck document and app-generated UUIDs.

## Status

Accepted.

## Grade

C — confirmed in the techstack grilling round.

## Evidence

`docs/archive/research/early-grilling.md` §13; D-015, D-018–D-035.
