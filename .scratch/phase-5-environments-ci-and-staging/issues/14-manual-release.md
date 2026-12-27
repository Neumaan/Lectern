# 14. Deploy a checked revision across staging

Status: ready-for-human

**What to build** — An operator can manually release a passing stage revision and distinguish a mixed deployment from a healthy one.

**Blocked by** — [03 Protect readiness and drain the API](03-protect-readiness.md), [04 Serve public and guest routes independently](04-public-and-guest.md), [07 Sign in with Google and revoke tester access](07-google-and-removal.md), [09 Keep tenant objects private in R2](09-private-objects.md), [10 Verify a pull request without hosted secrets](10-pr-checks.md), [11 Select compatibility and nightly tests](11-scheduled-coverage.md), [13 Migrate Neon and initialize staging settings](13-migrate-staging.md)

[Phase 5 · Release and recovery](../spec.md#release-and-recovery) · [Decisions](../decisions.md)

- [ ] Obtain human review for workflow and infrastructure edits. Refuse unverified revisions, failed migrations and unintended automatic deployment. Record a compatible predecessor when available.
- [ ] Deploy Astro, the workspace and Fastify from the same SHA. Verify observed release identities, HTTPS, DNS, public bootstrap, cache behavior, route isolation, probe outcomes and absence of admin routes.
- [ ] Prove mixed revisions and failed smoke cannot qualify. Preserve sanitized results and stop promotion when no safe predecessor exists. Keep rollback rehearsal separate from first deployment.

## Comments

### 2026-12-26 — Gate, release identity, smoke checker and workflow draft built offline, awaiting human review and live staging

**Committed on branch `t3/manual-release-gate-smoke`. Not merged into `stage`, not pushed.**

- **Release identity.** `@acme/config` exports `parseReleaseIdentity` and the `x-release-identity` header. Staging and production require `RELEASE_IDENTITY` to be a full lowercase 40- or 64-character SHA and reject branch names, short IDs and the null ID. The API sets the header in its request hook, so `/healthz` reports it and stays process-only. The site Worker receives it as the `RELEASE` text binding through `cloudflare.config.ts`. The workspace guard sends it on every navigation.
- **Gate.** `tooling/release/gate.ts` refuses a candidate that is not a full SHA, a trigger other than `workflow_dispatch`, a SHA not on `stage`, a required check whose latest run did not conclude `success`, an empty required-check list, and any migration result other than `success`. GitHub is reached through an injected client (`tooling/release/github.ts`: check-runs with `filter=latest`, and compare). The gate records the compatible predecessor: the release every surface serves now, if all surfaces agree, it is an ancestor of the candidate and its required checks passed. Otherwise it records a reason: `mixed-revisions`, `unidentified-surface`, `candidate-already-deployed`, `not-an-ancestor` or `unverified`. `tooling/release/predecessor.ts` defines the file schema once. Ticket 17 reads it with `readReleasePredecessor`.
- **Smoke.** `tooling/release/smoke.ts` reads identities from the API, public site, guest host and workspace. It reports findings under `release-identity`, `smoke`, `https`, `cache`, `indexing`, `route-isolation` and `admin-routes`. A release qualifies only with no findings. Findings name surfaces and paths, never hosts. The admin routes are the contract's `/internal/` operations plus the event harness paths. `safeFetch` gained `observe: true`, which returns redirects and error statuses as received.
- **CLI and workflow.** `node tooling/release/cli.ts gate|smoke` reads zod-validated settings. Hosts, the guest path, required check names and the request timeout come from repository variables. The protected `.github/workflows/release.yml` draft has only `workflow_dispatch` with a `candidate` input, `concurrency: staging-release` without cancellation and `permissions: {}`. **Release gate** runs only from `refs/heads/stage` with `checks: read` and `contents: read`, and exposes `verdict` and `predecessor` as outputs. **Release smoke** needs the gate. Neither job deploys. `docs/testing.md#staging-release` documents the operator flow. `GLOSSARY.md` adds **Release identity** and **Compatible predecessor**.

**Verified locally on Windows (Node 26.15.1, pnpm 12.29.0).**

- Each behavior test failed before its implementation, except the smoke and CLI modules, which were missing outright. Gate tests run against `tests/fakes/github-api.ts`, which follows GitHub's documented response shapes. Smoke tests run the real Fastify API, workspace guard and site headers on loopback servers. They cover a qualifying release, a mixed deployment, exposed operator routes from the real config harness on PGlite, cross-served hosts, plain-HTTP origins and an unreachable surface.
- `pnpm format:check`, `pnpm lint`, `pnpm deps:check`, `pnpm quality`, `ast-grep test` and `pnpm typecheck` passed. The full Vitest suite with `--maxWorkers=2` passed 744 of 763 tests on the first run. The other failures came from memory exhaustion on the shared machine: worker crashes, a WASM allocation failure and 5-second timeouts, all in files this branch does not touch except `smoke.test.ts`. All 10 affected files passed when rerun with `--maxWorkers=1`. `pnpm knip`, `pnpm dup` (0 clones) and `APP_ENVIRONMENT=ci pnpm test:e2e` (37 passed) passed. `pnpm workflows:check` passed: actionlint 1.7.12 and zizmor 1.33.1 strict reported no findings, with 2 suppressed. Both tools matched their GitHub release digests.

**Not done here.**

- Human review of `.github/workflows/release.yml`, and the repository variables it reads.
- A workspace Worker. The workspace is still served by the Vite guard. Porting it to Workers needs `cf` as a dependency of `@slides/web`, which needs owner approval. The identity header is wired into the guard that the port will reuse.
- The API does not send `X-Robots-Tag`, so smoke does not require it there. The spec requires it on all staging responses.
- Migration, deployment and rollback jobs (tickets 13, 15 and 17). Until they land, smoke checks whatever staging serves.
- Required checks run on pull request heads. A merge commit on `stage` has no check runs of its own, so the gate refuses it. A live run must confirm which checks exist on a `stage` SHA and set `RELEASE_REQUIRED_CHECKS` to match.
- Live staging proof: HTTPS, DNS and certificates on the real hosts, observed identities after a same-SHA deploy, deployed cache behavior, and a hosted run that refuses a push trigger and an off-branch SHA.

No box is ticked. The first two boxes need human review and live staging. The third box's mixed-revision and failed-smoke refusal is proven only against local servers.

### 2026-12-26 — Review fixes for the interfaces ticket 17 consumes

**Committed on branch `t3/manual-release-gate-smoke`, with local `stage` merged in. Not merged into `stage`, not pushed.**

- **Predecessor.** `tooling/release/predecessor.ts` exports `releasePredecessorSchema` and `parseReleasePredecessor(raw: unknown): ReleasePredecessor`. `readReleasePredecessor` goes through the parser. Both throw `Invalid release predecessor record.`
- **Smoke findings.** `SmokeReport.findings` is a list of typed records, not free text. `smokeFindingSchema` is a discriminated union on a kebab-case `category`: `unreachable`, `status`, `isolation`, `admin-route`, `redirect`, `cache`, `indexing`, `asset`, `https` and `identity`. Route findings carry `surface`, `method` and `path`. Status findings add numeric `expected` and `observed`. `parseSmokeReport` validates a report, and `describeSmokeFinding` renders the job summary.
- **Guest.** The `share` surface is `guest`, and the setting and repository variable are `RELEASE_GUEST_ORIGIN`.
- **Reasons.** Gate refusals are `{ reason, message }` records with reasons from `gateRefusalReasons`. Verdicts, refusal reasons, predecessor reasons and smoke categories are all kebab-case. A test enforces this, and the schemas document it.
- **Migration result.** `MIGRATION_RESULT` is required. It is `not-run`, `success`, `failure`, `cancelled` or `skipped`. The gate job passes `"not-run"`. A gate after migrations must pass the migration job's result, and refuses anything but `success`.
- **Job outputs.** The smoke job exposes `qualified` and `report` (the report as JSON) next to the gate's `predecessor` output. There is no artifact upload.
- **First parent.** The gate admits only a candidate on `stage`'s first-parent history. The GitHub client walks first parents from the branch head, bounded by compare's `behind_by`. The GitHub fake models merge commits and serves `GET commits/{ref}`.
- **Owners.** Smoke reads `APP_ROUTES.signIn`. `@acme/config` exports `cacheControl`, which the site headers and smoke both read.

**Verified locally on Windows, using targeted checks only, per the owner's instruction.** The verification log is in the hand-off report. The full suite, `pnpm check` and `pnpm test:e2e` were not run.

### 2026-12-26 — Release identity supplied through the staging deploy path

**Committed on branch `t3/manual-release-gate-smoke` after merging `stage` with ticket 12. Not merged into `stage`, not pushed.**

Merging ticket 12 broke `tooling/staging/definitions.test.ts`, because the staging targets never supplied `RELEASE_IDENTITY`. The identity changes with every deploy, so no definition, inventory target or synced secret holds it. A test now fails if one does.

- **API.** Render sets `RENDER_GIT_COMMIT` to the deployed commit at build time and run time. Render's [default environment variables](https://render.com/docs/environment-variables) list it for all runtimes. `parseReleaseIdentity` reads it when `RELEASE_IDENTITY` is absent and refuses to start when both are set and differ. `requireReleaseIdentity` in `lib/release.ts` is the one owner of this mapping.
- **Workers.** `deployArguments` takes the deploy job's env and adds `--var RELEASE:<sha>` for the site and workspace. It refuses a missing or invalid identity. The same `RELEASE_IDENTITY` feeds `loadSiteWorkerEnv` and `vite.config.ts` at build time.
- **Verified.** The definitions test now passes each target through its parser with the identity from its deploy path: `RENDER_GIT_COMMIT` for the API, and the deploy job's `RELEASE_IDENTITY` for both Workers. Targeted Vitest, `tsc -b`, `pnpm knip`, `pnpm dup`, `pnpm deps:check` and `definitions.ts check` passed. `deploy-args site` printed `--var RELEASE:<HEAD>` with an identity, and exited 1 without one or with `stage`.
- **For the deploy job (tickets 15 and 17).** It must set `RELEASE_IDENTITY: ${{ inputs.candidate }}` for the site and workspace builds and for `deploy-args`. It must deploy Render by the candidate commit, not the branch head, so `RENDER_GIT_COMMIT` matches. The current `release.yml` has no deploy job, so it needs no change.
