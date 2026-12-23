# Grilling decision log — artifact platform

This log records the sequence of decisions and proposals. Current rules are in the graded decisions and specs. The source links in each detailed spec point back to the relevant rounds and question numbers. [Decision register](01-decisions/README.md) · [Detailed specs and source links](03-spec/spec-plan.md#detailed-specifications) · [Phase 1 decisions](#30-phase-1-monorepo-and-quality-baseline)

Do **not** put secrets in this file. The API key pasted in chat is intentionally omitted. Move it to Infisical/env and rotate it.

## 0. Source files read (all of them)

| File | What it is | Status |
|---|---|---|
| `05-feature-matrix (2).md` | Competitive matrix, MagicSlides vs Plus AI | Read in full |
| `05-feature-matrix (1).md` | Same file — SHA-256 `D31C3BD88949006C01BED27BC299D7FA0D91BF81BD896BDECE34EAC332106F20`, identical to the one above | Read in full |
| `open-source-projects (1) (1).md` | 14 Nov 2026 "Open-source projects for the platform" | Read in full |
| `import-export (2).md` | 9 import types, 6 export types | Read in full |
| `techstack (8).md` | How Claude makes slides and PPTX, two routes | Read in full |
| `export-review-deduplicated.txt` | 1008 lines: PDF/Docs/Slides export review + 2 Dec slides-product stack + Chat-to-Artifact Platform Notes | Read in full, including lines 881–1008 |
| `pptx-flow.zip` → `README.md`, `01-slide-format.md`, `02-themes-and-layouts.md`, `03-generation-flow.md`, `04-pptx-export.md`, `05-build-plan.md` | 10 Dec 2026 PPTX flow spec | All six read in full |

## 1. Settled decisions (Round 1)

| # | Decision | Consequence |
|---|---|---|
| 1a | All **four artifact types** in v1: Docs, Slides, Sheets, MD | Overrides `pptx-flow/README.md` §"out of scope", which defers Docs/Sheets/MD. That file must be updated. |
| 2 | **PDF is an export, not an artifact type** | One canonical source per artifact, many exporters. No editable PDF editor. |
| 3 | No **Design** inside an artifact for now | Still needs clarification: exclude the Design artifact type only, or also no theme/layout tools in the editors? Open question R2Q1. |
| 4 | Chat **plus** artifact panel; artifact shareable by link; **multiple people edit the same artifact in real time** | Real-time collaboration is now in scope. Overrides the competitive matrix's "neither has real-time collaboration — our opportunity space". Needs a concurrency model. |
| 4b | "Artifacts like a standalone app. Like Claude, give …" — message was cut off | Open question R2Q2: what "standalone app" means. |
| 5 | All **nine import types** from `import-export (2).md` are wanted | Directly conflicts with `pptx-flow/03-generation-flow.md` §3.2 (v1 = topic + pasted text only) and `README.md` §out of scope (defers PDF, Word, PowerPoint, Excel, links, YouTube). Needs a per-type import matrix and a service split. |
| 6 | Grill the stack conflict and **make a new MD file** | This file is that MD file. Stack questions are Round 2. |
| 7 | Re-read everything properly, paste it, keep grilling | Evidence pasted in §3 below; questions in Round 2. |
| 8 | App currently has **512 MB RAM**, expandable later when there are users | Hard cap for v1. Go conversion service `https://docconv-pl98.onrender.com/v1/convert`, header `X-API-Key`, also 512 MB on Render free plan. Key redacted here. |

## 2. Open conflicts to resolve

1. **Scope:** four types now vs `pptx-flow` "Docs, Sheets and Markdown come later".
2. **Imports:** nine inputs now vs "prompt + pasted text; files and links come later".
3. **Deck format:** `open-source-projects` "a deck is JSON, rendered as HTML" vs `pptx-flow` "restricted HTML per slide + JSON index" (its own open decision #1).
4. **Tooling:** 14 Nov stack (oxfmt/oxlint, Prettier absent, Plausible/Umami, no editor libs, no Python service) vs 2 Dec stack (Prettier, Zod 40k, Zustand/Immer, react-moveable, dnd-kit, Tiptap, PostHog, Langfuse, Python + uv service). `pptx-flow` cites both.
5. **Concurrency:** version-check "a person's edit wins" in `01-slide-format.md` §1.1 and `03-generation-flow.md` §3.8 vs real-time multi-user editing now required.
6. **PDF memory:** `export-review` §7 measured 445–470 MB for one hard Docs job and 616 MB for two concurrent; §5 says 512 MB is too tight and recommends ≥1 GB. User says 512 MB for now. The Go converter also has 512 MB.
7. **Go service role:** endpoint `/v1/convert` exists, but its accepted inputs and outputs are undocumented here.

## 3. Verbatim evidence pasted for the grilling

### 3.1 User's stated scope (chat message)

> I want to make a project where AI can create docs, slides, sheets, and MD files that are beautiful, with beautiful designs, and editable. As I paste it, I want it like how you handle it, like artifacts. In artifacts, those different types of artifacts exist, like doc, slides, and every artifact has its own type of editor and its own type of export files. I want that. AI can create those docs, sheets, PPTs, and MD files: these four types of artifacts, and PDFs also. This fifth type of PDF can come in docs, I think. These types of artifacts: no sites, no design, nothing else, just for now, this much. Those artifacts can be edited by users also, and mainly it's created by AI. AI created it using, as Claude did, like, "read those files I pasted."

### 3.2 `import-export (2).md` — full

> The product has 9 ways to bring something in and 6 ways to get something out.
>
> **Import:** 1 Topic or short prompt — the idea itself; AI writes the whole deck. 2 Pasted text — text turned into slides in the same order. 3 PDF — text and tables; scanned PDFs are read too. 4 Word file — text and headings. 5 PowerPoint file — text and speaker notes, not its design. 6 Excel or CSV file — numbers and tables, which can become charts. 7 Website link — main text of the page. 8 YouTube link — captions; a video with no captions cannot be used. 9 Screenshot of a slide — layout, text and colors recreated as an editable slide.
>
> Along with the content, the user also chooses the number of slides, the language, the tone and audience, and the theme.
>
> **Export:** 1 Deck in the app — full deck, ready to edit, always kept in the user's account. 2 PowerPoint file — editable .pptx with real text and shapes. 3 PDF — looks exactly like the deck in the app. 4 Google Slides — the deck opened as a Google Slides file. 5 Images — one image per slide, PNG or JPG. 6 Share link — a page anyone can view; can have a password, counts views.
>
> Every import ends up as a deck in the app. The user edits there. Every export is made from that same deck, so changing a slide once changes it in all the exports.

### 3.3 `pptx-flow/05-build-plan.md` §5.3 — open decisions (full)

> 1. **The deck format changes.** `open-source-projects.md` says "a deck is JSON, rendered as HTML". This plan uses restricted HTML per slide with a JSON index, because it gives the AI more design freedom while staying exportable. Confirm, and update that file.
> 2. **Fonts in the .pptx.** This plan uses Office fonts in the file plus a fit check. The other choice is to limit themes to fonts that ship with Office, which is safer but plainer. Decide per theme.
> 3. **Web search provider.** Tavily, Brave or Serper. Not chosen.
> 4. **SVG images in PptxGenJS.** Check whether PptxGenJS embeds SVG cleanly in current PowerPoint. If it does, icons can stay sharp vectors instead of PNG.
> 5. **Free-form slides.** v1 allows catalog layouts only. A later "custom layout" mode would let the AI design a new slide within the same format rules, with stricter checks. Decide after the benchmark.
> 6. **License checks.** Confirm each MIT template's `LICENSE`, each font's license, and the Open Design license before using ib-pitch-book. Have someone qualified review before launch.

### 3.4 The two conflicting stacks

**14 Nov — `open-source-projects (1) (1).md`, "for the platform":**
TypeScript 7 native compiler; Node.js; pnpm; Turborepo; **oxlint + oxlint-tsgolint**; **oxfmt**; dependency-cruiser; knip; ast-grep; jscpd; syncpack; Husky; lint-staged; commitlint; gitleaks; OSV-Scanner; Zod 44k; @t3-oss/env-core; Stryker; fast-check. React + React Compiler; Astro; Vite; Tailwind v4; shadcn/ui + Radix; Phosphor Icons; React Router; TanStack Query; XState; React Hook Form; TanStack Table; Recharts; Testing Library; Vitest; Playwright. Fastify; oRPC; fastify-raw-body; Clerk; Inngest; pino; ky; sharp; nanoid; date-fns; React Email. Neon Postgres 18; Drizzle + drizzle-kit; node-postgres; Postgres 18 in Docker. node:crypto; Infisical; DOMPurify. **Plausible or Umami**; Sentry. Build ourselves: rate limit hook, SSRF-safe fetcher, error vocabulary, config package, role checks.

**2 Dec — embedded in `export-review-deduplicated.txt` lines 378–581, "for the slides product":**
TypeScript; Node.js; **Python + uv**; pnpm; Turborepo; oxlint + oxlint-tsgolint; **Ruff, mypy, pytest**; **Prettier**; dependency-cruiser; knip; ast-grep; jscpd; syncpack; Husky; lint-staged; commitlint; gitleaks; OSV-Scanner; Zod 40k; @t3-oss/env-core; Stryker; fast-check. React; Astro; **Starlight**; Vite; Tailwind v4; shadcn/ui + Radix; Phosphor Icons; React Router; TanStack Query; XState; React Hook Form; **Zustand, Immer, react-moveable, dnd-kit, Tiptap**; Recharts; Testing Library; Vitest; Playwright. Fastify; oRPC; fastify-raw-body; Clerk; Inngest; **Vercel AI SDK; MCP TypeScript SDK**; pino; ky; sharp; nanoid; React Email. Neon Postgres 18; Drizzle; node-postgres; Postgres 18 in Docker. node:crypto; Infisical. **PostHog; Sentry; Langfuse**. **PptxGenJS; Gotenberg; Docling; pandas; trafilatura; yt-dlp; PaddleOCR; OpenCV; scikit-image; FastAPI; Uvicorn; FFmpeg; pixelmatch; pdf.js.** Build ourselves: slide schema/layouts/editor, slide viewer, PPTX exporter, text fit, generation orchestration, whole slide generators, slide cloning, credit ledger, SSRF-safe fetcher, rate limit hook, SSE, stock image clients, error vocabulary and config.

**Handoff note:** `pptx-flow/05-build-plan.md` §5.2 says the packages "fit the stack in `open-source-projects.md`: TypeScript, Fastify with oRPC, Inngest, Neon Postgres with Drizzle, R2, PptxGenJS, Playwright, the Vercel AI SDK, Zod, Langfuse" — i.e. it already blends the two.

### 3.5 `export-review` §7–§9 — memory and recommendation (key lines)

> Tested result: Chromium print was the only engine that rendered everything correctly, including Hindi, Arabic and Chinese. It needs about 330 MB for simple documents and 445-470 MB for a hard one, one job at a time. Two hard jobs at once reached 616 MB.
>
> Hard document, one job: Chromium print 1.7 s / ~434 MB / 4.7 MB / 23 pages / selectable text Yes / 66 links. Typst 7.6 s / 227 MB / 5.1 MB / 25 pages / all scripts / 72 links.
>
> Hard document, 2 jobs at once: ~616 MB — over the limit. Memory-saving flags did not change the peak (443 vs 445 MB).
>
> Recommendation: Slides in the browser; Docs and PDF on a one-job-at-a-time Chromium queue, or Typst if you can drive it from your own document model; Sheets from your table model.
>
> Practical pattern: API container with 1 minimum replica, a worker for file generation that scales to zero, a queue between them, files in object storage (Cloudflare R2, S3 or Azure Blob), metadata in a free-tier database (Neon, Supabase).
>
> Typst under concurrency, Gotenberg itself, and how I make Sheets into PDFs were not tested.

### 3.6 `techstack (8).md` — Claude's two routes (summary of the full file)

Route A (Slides artifact): Bash in a Linux sandbox writes `project/deck.json`, `project/deck.css`, one HTML file per slide on a 1920×1080 canvas; the Artifact tool uploads them; the type's own `app.js` / `editor.js` / `read-worker.js` display and edit; `export.js` bundles PptxGenJS + JSZip and builds editable PPTX in the browser; PDF uses a custom `jpegPagesToPdf` writer — one JPEG page per slide, invisible selectable text (render mode `3 Tr`), accessibility tags; `capture.js` clones the page, freezes animation, serializes through `<svg><foreignObject>`, draws to canvas.

Route B (real .pptx via code): Ubuntu container, `pptxgenjs` (Node) or `python-pptx`; edit existing decks by unzipping and editing slide XML; preview with LibreOffice → PDF → images; a pptx skill file is read before writing code. Not run in that conversation.

### 3.7 `05-feature-matrix` — the competitive baseline

Shared/table stakes: prompt/text/PDF/DOCX/PPTX inputs, outline-first flow, editable PPTX + Google Slides output, AI rewrite and remix, template galleries, AI/web images, team tiers with branding, MCP + REST APIs.

Neither has: **real-time collaboration**; URL/YouTube research with citations on slides; presentation quality scoring; overflow-aware layout QA; multi-document synthesis; pooled credits; bulk generation UI; chart data from live spreadsheets.

## 4. Round 2 — settled

| # | Decision | Consequence |
|---|---|---|
| R2Q1 | Exclude only the **Design artifact type** (Claude artboards). Theme/layout pickers stay available inside editors. | Design artifact type is out; "beautiful" still comes from themes + layouts. |
| R2Q2 | **(c) Both**: standalone web app with chat + artifact panel, and each artifact has its own shareable URL/full-screen editor. | Share links become real routes, not just a copy button. |
| R2Q3 | **For get, real-time collaboration is out.** Multiple users can **comment only**; editing by guests waits until more RAM. | Do not add Yjs/Hocuspocus in v1. Keep version checks for AI vs owner edits. Real-time collab returns to the backlog. |
| R2Q4 | **Role-based** share links (view / comment / edit roles defined later); **view analytics are wanted**. | Add a view counter/analytics on share links. Analytics stack = hosted PostHog. |
| R2Q5 | Check **Xberg** support first before locking import mapping. | Fact-finding dispatched; result pending. |
| R2Q6 | "You call it" on the Go converter. | Decision reserved until `/v1/convert` docs are available. Endpoint returned **503** on two GET attempts (Render free-plan cold start); no docs retrieved. |
| R2Q7 | **(a)** Restricted HTML per slide + JSON index. | Confirmed. `open-source-projects.md` must be updated. |
| R2Q8 | **oxfmt** (formatter) + **oxlint** (assumed from "serif" typo) + **hosted PostHog**. Keep **TS7 native compiler + oxlint-tsgolint**. | Drop Prettier. Confirm "serif" and "White" meanings in Round 3. |
| R2Q8b | Browser-first philosophy: use the **user's browser wherever possible** (notably PPTX export). Use the Go converter **only for specific server jobs such as HTML → PDF**. | No server Chromium in v1. Keeps within 512 MB. |
| R2Q9 | **Two services only**: main app **512 MB**, Go converter **512 MB**. Astro and "White" on Cloudflare (name to confirm). | Hocuspocus/collab service is out. Frontend/hosting on Cloudflare. |
| R2Q10 | **No single model** — use whatever model is appropriate per job. | Model-agnostic adapter layer; no hard-coded provider. |

## 5. Folder inventory (done without reading full files)

SHA-256 dedup found **11 exact-duplicate groups**. Unique content falls into four generations:

1. **No. 1–18 docs + techstack.md + build-plan.md** (1 Dec): "MagicSlides alternative" / Vellum PRD, architecture, DB design, API spec, AI architecture, roadmap, gap analysis, risk register, sources index.
2. **pptx-flow/** + `prd.md`, `import-export.md`, `open-source-projects.md`, `techstack*.md`, `build-plan.md`, `implementation-plan.md`, `tickets.md`, `spec.md`, infra docs (2–10 Dec): the refined "Slides product" spec, PPTX-first.
3. **Export research**: `export-review-deduplicated.txt/.md`, `PDF, Docs and Slides Export Full Review and Options.md`, `clauderesearch.md`, `Pasted text (1).txt`, `Pasted text (2).txt`, `Chat-to-Artifact-Platform-Notes.md`, `techstack (8)/(9).md`, `vellum-v2-vs-slides-artifact.md`.
4. **KDP book studio / site design**: `techstack (7).md`, `features.md`, `DESIGN.md`, `antigravity-design-md-prompt (1).md`, `dashboard-uiux-audit.md`, `marketing-uiux-audit.md`, `saas-launch-checklist.md`. Out of scope per "no sites, no design" — likely archive.

`AGENTS.md`, `README.md`, `architecture.md`, `ci.md`, `testing.md`, `security.md`, `config-reference.md`, `ai-code-policy.md`, `0001-monorepo-foundations.md`, `pull_request_template.md` are repo/coding rules, not product docs.

## 6. Xberg fact-finding (completed)

Source: GitHub `xberg-io/xberg`, docs.xberg.io, crates.io, CHANGELOG. Version **1.5.5** is real and current (published 2 Dec 2026), **MIT**. It is the rebrand of Kreuzberg.

- **It is a document *reader/extractor*, not a faithful HTML→PDF maker.** The research file's description is accurate. It has a `pdf` output mode, but that merely re-lays extracted Markdown as text: US Letter, DejaVu Sans, **no images, no original layout/fonts**, and CJK/Devanagari/emoji become empty boxes. It is not a substitute for Chromium/Typst PDF generation.
- **Inputs: 112 formats / 146 extensions** — PDF (text layer + scanned), DOCX/DOC, XLSX, PPTX, images (PNG/JPEG/WebP/TIFF/SVG/HEIC/…), HTML/XML, text/MD/LaTeX/Typst, EML/MSG/PST, archives (recursive), CSV/TSV/JSON/YAML, SQLite/DBF, audio/video (Whisper), URLs (crawl mode), 426 source languages.
- **Features:** text, **tables** (cell structure, merged cells → Markdown/JSON), metadata, layout detection, images, OCR (Tesseract default, PaddleOCR, Sceptre, VLM), chunks/embeddings, language detection, keyword extraction, NER, redaction.
- The file's "lost the Hindi heading" was a **configuration choice** (`eng` only), not a limit: `--ocr-language eng+hin` works. The file's exact benchmark numbers (0.13 s, 3.2–4.1 s, ~342 MB) are its own measurements, not independently verified; 342 MB leaves little room in a 512 MB service.
- **Bindings:** Rust crate `xberg`, Python `xberg`, Node `@xberg-io/xberg` / WASM, **Go `github.com/xberg-io/xberg/packages/go`**, plus 10 more. CLI and `xberg serve` (single POST) also exist.
- **Decision R2Q5 (now unlocked):** Xberg covers imports 3–9 (PDF, Word, PowerPoint, Excel/CSV, website, YouTube via audio/URL, screenshot via image OCR) plus Markdown. It does **not** replace the Go converter for HTML→PDF.
- **Dependency question required by AGENTS.md:** adding `github.com/xberg-io/xberg/packages/go` to the Go service needs approval (package, why, what was checked). It is MIT, has 14 CLI commands and multiple bindings; not yet installed or run locally. Do not add without a yes.

## 7. Still open (Round 3)

- Which generations are canonical vs archived.
- Project name and package scope (Vellum? Acme? something else).
- What "oxfmt plus serif" and "Astro and White" mean exactly.
- Go converter capabilities (503 blocked verification).
- Whether Xberg Go binding joins the Go converter service (512 MB ceiling; ~342 MB observed peak) or stays out of v1.
- Export matrix per artifact type.
- Whether to rewrite conflicts in place or mark superseded.

## 8. Round 3 answers + verified facts (10 Dec)

### 8.1 Settled

| # | Decision |
|---|---|
| R3Q5 | **oxlint + Ruff** are the linters; **oxfmt** is the formatter; **Astro and Vite on Cloudflare**. ("serif" → Ruff; "White" → Vite.) |
| R3Q7 | Export matrix accepted **with share link added to Sheets**: Slides → PPTX, PDF, PNG, share link; Docs → DOCX, PDF, MD, HTML, share link; Sheets → XLSX, CSV, PDF, share link; MD → .md, PDF, HTML, share link. |
| R2Q6 | **Use the key** — user explicitly authorized probing the private service. Key was never written to a file or echoed in output. |
| — | **Delete exact duplicates, keep originals.** Done: 14 files deleted. All had byte-identical kept twins; a clean backup of the 61 kept text files is at `C:\Users\Iamha\AppData\Local\Temp\opencode\slides-canonical-backup.zip`. No duplicate hash groups remain. |

### 8.2 Go converter contract — verified by live calls

`POST https://docconv-pl98.onrender.com/v1/convert`, header `X-API-Key`, **multipart/form-data** required. Rate limit reported as 120 requests (headers `x-ratelimit-*`). No OpenAPI/docs endpoints (`/openapi.json` 404, `/docs` 404, `/health` 404).

Validation errors, in order:
1. Empty form → `provide one of file, html or url`
2. With `url` but no `to` → `to is required`
3. Raw `html=` string was classified as `txt` (`cannot convert txt to pdf`) — send an actual `.html` file in the `file` part instead.
4. `to=txt` → 422 unsupported conversion.

**Verified working call:** `file=@conv-test.html;type=text/html` + `to=pdf` → HTTP 200, `Content-Type: application/pdf`, 12,998 bytes, `content-disposition: attachment; filename="output.pdf"`. Header `%PDF-1.4`, contains `Skia/PDF`, `/Type /Font` and `/ToUnicode` — real text PDF, not a raster. `to=md` → 200 `text/markdown` (41 bytes).

### 8.3 New principles from the user

- **Everything config-driven and dynamic; nothing hard-coded**; the user must be able to change anything later.
- The existing 70+ files are **random research**, not the spec. The final docs must contain **only verified, graded decisions**, in **very few files**, not many folders.
- **Do not build docs yet** — continue grilling until the decisions are fixed.
- R3Q8: "find more possibilities in a better way" for comments/collaboration.

## 9. Round 4 — settled

| # | Decision | Consequence |
|---|---|---|
| R4Q1 | Product name is **Acme** (for now). | Title and package scope use `acme`. |
| R4Q2 | Config-driven = **(a) + (b) + (c)**: *everything* is configurable — types, handlers, exporters, themes, layouts, prompts, models, roles, limits — with **runtime editing in an admin UI**, Zod-validated, stored in Postgres. No redeploy to change anything. | Config is a first-class subsystem, not a constants file. Every old doc claim about hardcoded choices is discarded. |
| R4Q3 | Grading: verify by **decision**, by **primary source**, by **execution**. **Assumptions are removed from the main docs folder** (kept elsewhere, never in the spec). | Grades A/B/C only inside `docs/`; grade D goes to a separate assumptions area outside it. |
| R4Q4 | Reject the 3-file proposal. `docs/` must have **ADRs, decisions, many properly scoped files, and sub-folders**. | Nested structure with an ADR series and a decision register. |
| R4Q5 | All 70+ old files are **evidence only**. No claim from them enters the spec or new docs unless re-verified and graded here. | The two-conflicting-stacks problem is discarded, not resolved. |
| R4Q6 | Comments: **(c) SSE on the main app + (a) polling fallback**. No new service, no new dependency. | Fastify raw response stream; polling interval configurable. |
| R4Q7 | **Do not add Xberg.** User is handling it in a different chat. | No Xberg dependency, no import work on it here. Imports 3–9 stay unassigned until that other work lands. |

## 10. Next frontier (Round 5)

- Exact `docs/` sub-folder layout and ADR/decision naming.
- Where assumptions live (outside `docs/`).
- The literal config surface: which keys/settings must exist on day one.
- ADR format and status vocabulary.

## 11. Round 5 — settled

| # | Decision | Consequence |
|---|---|---|
| R5Q1 | Accept the `docs/` layout with sub-folders. | Built as specified. |
| R5Q2 | **No ADR for the converter service** — it already exists. Browser-first is the target but not the only execution path; the converter is also used. | ADR 0003 states browser-first with converter fallback. The main application is the focus. |
| R5Q3 | Assumptions live outside `docs/` and are short-lived: grill and fix them. | `assumptions/README.md` at repo root. |
| R5Q4 | Config surface accepted but incomplete; more keys will be found by drilling remaining files. | Config keys from research go to `research/config-backlog.md`, not `docs/`. |
| R5Q5 | Research files are kept in a `research/` folder and deleted one by one after drilling. | 59 files + `pptx-flow/` moved into `research/`; evidence registry records path, hash and bytes. |
| R5Q6 | Docs only; no application code was built. | Confirmed by the resulting file tree. |

## 12. Build record

Created `docs/` with `00-index.md`, `01-decisions/` (README + D-001…D-017), `02-adr/` (README + 0001…0008), `03-spec/` (README + 9 documents), `04-evidence/registry.md`, plus `research/README.md`, `research/config-backlog.md` and `assumptions/README.md`.

All content in `docs/` is derived from graded decisions. No research claim was copied into the specification. The converter key was never written to a file.

## 13. Techstack round — settled

All eight files whose names contain `techstack` were read and drilled. The three documents describing other products (`techstack (7).md`, `techstack (1).md`, `techstack.md`) yielded only an exclusion decision. The remaining five were the basis for the runtime, framework, package-manager, hosting, data, auth, billing, job, editor, export, operations and quality-gate decisions.

| # | Decision | Consequence |
|---|---|---|
| Q1 | The three out-of-scope stack documents are archived, not used as Acme evidence. | D-034. |
| Q2 | Main app on Render, 512 MB, with Astro/Vite static on Cloudflare and Node 26 LTS. | D-021. |
| Q3 | No Python runtime service; the private FastAPI/uv service and its OpenAPI client are removed. | D-018; D-015 amended to drop Ruff. The Python service's proposed jobs were Docling parsing, trafilatura, yt-dlp, pandas, python-pptx, PaddleOCR/OpenCV/scikit-image; Gotenberg was a separate LibreOffice container; `techstack (8).md` Route B used python-pptx in a sandbox and was never run. |
| Q4 | Fastify with oRPC and Zod. | D-022. |
| Q5 | Neon Postgres 18, Drizzle, `pg`, `uuidv7()`, R2. | D-023. |
| Q6 | Clerk now, behind an adapter that can be swapped to Better Auth; internal user id is authoritative. | D-024. |
| Q7 | Dodo Payments merchant of record with our own credit ledger, all plan data in config. | D-025. |
| Q8 | Upstash Redis for rate limits, job state and SSE progress; no Inngest. | D-026. |
| Q9 | shadcn/ui, Tailwind v4, Phosphor, TanStack Router/Query, Zustand+Immer, XState, Tiptap, react-moveable, Recharts; no dnd-kit yet. | D-027. |
| Q10 | PptxGenJS and JSZip export in the browser, as settled in D-010. | D-028. |
| Q11 | Go converter is the main PDF path; Typst was identified as the fallback in `techstack (5).md`, `techstack-final.md` and `techstack-verified.md`, with a measured 7.6 s / 227 MB CLI run and untested concurrency. | D-029. |
| Q12 | 1920 by 1080 as a runtime-config default. | D-030. |
| Q13 | Resend, Sentry, hosted PostHog; Langfuse is hosted, optional, config-driven, off by default and costs no RAM in either 512 MB process. | D-031. |
| Q14 | All quality gates accepted, including Stryker, knip, jscpd, syncpack, dependency-cruiser, ast-grep, Husky, gitleaks, OSV-Scanner, fast-check, Playwright in CI and Zod schema validation. | D-032. |
| Q15 | Vercel AI SDK with Mastra orchestration, the user-named Pixel stock provider, fal.ai generation and no hard-coded model or provider. Xberg excluded per D-R4Q7. | D-033. |
| Q16 | Python removed entirely; D-015 amended to drop Ruff. | D-018. |
| Q17 | Langfuse takes no local RAM when hosted; self-hosting is rejected. | D-031. |
| Q18 | Stock photos are Pexels first, then Unsplash after production approval, with attribution and download tracking. "Pixel" was a mistaken name. | D-033; detailed in `docs/03-spec/tech-stack.md` §8. |
| Q19 | Best job option: in-process Postgres job table plus Upstash state, SSE from main app, Mastra workflows. | D-026. |
| Q20 | The Go converter is "Gogonbutter", not Gotenberg. It stays primary; Typst is the secondary fallback only. | D-029; `docs/03-spec/tech-stack.md` §10. |
| Q21 | The eight techstack files were moved to `C:\Users\Iamha\Downloads\done\` after the decisions were written. | D-034; registry statuses updated. |

Conflicts resolved in this round: Python vs no-Python, Ruff in D-015, Upstash vs D-012's "no new service", Inngest vs no third service, Clerk vs Better Auth, four Render services vs D-011, Typst vs D-010, Google Slides/JPG/HTML exports vs D-008, one-JSON-deck vs D-017, and multiple pricing plans vs D-009.

## 14. Detail audit of the four core techstack files

The user asked that `techstack-final.md`, `techstack-verified.md`, `techstack (8).md` and `techstack (5).md` be checked line by line so no implementation detail was lost. The result is `docs/03-spec/tech-stack.md`, which records the resolved stack, the per-layer mechanics, the repository tree, the job/export/ingest/billing rules, the pre-build checklist and a gap-audit section.

Corrections made in this audit: the stock provider is **Pexels then Unsplash**, not the earlier placeholder "Pixel"; the PDF converter is the user's **Gogonbutter**, not Gotenberg; Typst is the **secondary** PDF fallback, not the primary renderer; Mastra is adopted although `techstack (5).md:200` says it is not in the stack. Nothing was moved a second time — the eight source files remain in `C:\Users\Iamha\Downloads\done\`.

## 15. User correction — ungraded detail removed

The user objected that Husky, the other output runners and prompt-injection defences were written as if graded, when they were not, and asked for the remaining questions. `docs/03-spec/tech-stack.md` was rewritten with Part A (adopted decisions only) and Part B (thirteen precise open questions, each with concrete options). D-033 was amended to state that prompt-injection defences are not graded and no defence is claimed. No answer has been given to the Part B questions yet.

## 16. Slides-first scope and Q36–Q48 follow-up

- Phase one releases Slides and its supporting SaaS capabilities. Docs, Sheets, Markdown and a standalone PDF offering are deferred. The launch feature list and day-one export options remain open (Q37, Q42).
- The product name is runtime configuration and the final brand is open. The workspace uses neutral app and package paths (Q40).
- Local Husky, lint-staged and commitlint hooks are approved (Q36). TypeScript 7 is the only compiler and typechecker. Strict flags, explicit source extensions, no path aliases and the named tool exceptions are recorded in D-015 and D-032 (Q39).
- English is the phase-one interface language. Deck languages and right-to-left layout remain open (Q41).
- Use the configured model roles and cache shared layout and theme instructions where supported. Generated-image providers and models remain open (Q43).
- Measure AI input handling before grading a defense. An open-source evaluation candidate is tracked in the tech-stack spec. The application and any measured results are pending (Q38).
- Live Gogonbutter discovery is recorded in D-016. Import handlers and Typst fallback mechanics remain open (Q44, Q45).
- Billing and sharing implementation details remain open (Q46). A Neon-backed probe is requested, with its cadence and hosting policy still to decide (Q47). The build order is a working plan (Q48).

## 17. Paid Slides launch, inputs and catalog review

- Q37 confirms all four launch outputs: editable PPTX, whole-deck PDF, direct per-slide HTML-to-PNG, and a web share link with guest comments.
- Q38 selects Promptfoo for defensive evaluations. Public maintenance evidence is in the tech-stack spec. Test results are pending a runnable application.
- Q41 requires multilingual decks with an English interface. Gamma is the competitor benchmark. The initial language list and right-to-left fidelity requirements remain open.
- Q42 and Q44 confirm paid checkout, guest comments, and upload-based generation. Cover all documented Gogonbutter input types for raw source generation. PPTX design reuse and editable layout import remain separate workflow decisions. D-016 records the public route check and unverified integration paths.
- Q45 restricts the Typst fallback to Gogonbutter API unavailability.
- Q46 confirms a paid subscription and separately purchased credit packs through Dodo. Failed generations incur confirmed billable token usage. Reservation settlement policies for unused or unknown usage are open.
- Q47 supersedes the earlier proposal to query Neon on every ping. Routine Render liveness checks leave Neon idle. Render's allowance is workspace-wide and plan selection is open.
- The supplied `finalstack.md` is a cross-project catalog. The Slides-specific conflicts and conditional tool choices are recorded in the tech-stack spec.

## 18. PowerPoint workflows and failed-generation charges

- Phase one supports PowerPoint files as raw source material, reusable themes and editable decks. Editable imports can become reusable templates. The implementation design uses PresentationML for theme and object data, with Gogonbutter for extraction and optional reference rendering. Exact unsupported-object and file-extension coverage is open.
- Confirmed billable token usage remains chargeable when a generation fails for a reason attributable to the user or model provider. Unknown usage requires reconciliation. Settlement of unused credits and verified failures in our service is open.
- Defer the cross-project stack conflicts to the next decision round.

## 19. Catalog decisions Q49–Q53

- Q49 keeps TanStack Router and TanStack Query.
- Q50 keeps the in-process runner, Postgres job records and Upstash progress. Verify restart recovery and prevent duplicate model calls or credit charges.
- Q51 selects Brevo's HTTP API for transactional email.
- Q52 keeps optional Langfuse over HTTPS as an external telemetry service. Either managed or separately self-hosted is technically viable. The hosting decision is open. Billing stays in Postgres.
- Q53 removes GitHub star counts from dependency review, including the older named exceptions.
- Q54 selects Langfuse Cloud Hobby for launch. Actual exported units per deck remain to be measured.

## 20. Shared configuration review

- Q63 exposes capabilities to customers only when they launch, with no disabled entries or teasers for future features. Runtime configuration lists launched capabilities, and paid entitlements apply to those capabilities. Customer-cohort rollout controls are deferred.
- Q64 separates interface language, artifact language and regional formatting. The launch interface remains English.
- Q65 uses one credit ledger across artifact types and records the pricing rule for each billable job.
- Q66 selects integrated providers through validated configuration and keeps credentials separate.
- Q67 defines import and export contracts per artifact type, including input channels, formats, size limits and handlers. Exact limits and remaining assignments are open.
- Q68 scopes share permissions and analytics to an individual artifact. The sharing model is shared across artifact types.

Deferred questions kept from the configuration backlog: document editor blocks, widgets and comment types; slide validator rules and measurement thresholds; theme token and layout slot schemas; share-link passwords and analytics switches; exact import caps and handler assignments; format-specific runner choices. Review these in their relevant source rounds.

## 21. SaaS launch checklist questions

Source: `C:/Users/Iamha/Downloads/done/saas-launch-checklist.md`. The user asked to move the source before the next question round.

- Q69 confirms a general-purpose commercial Slides SaaS for creating editable decks across presentation use cases. The proposed consultant focus was rejected.
- Q70 confirms public signup and self-service paid checkout at launch, with no invite-only pilot.
- Q71 confirms a single owner per launch account and guest sharing. Team seats, shared ownership and organization billing are deferred.
- Q72 confirms a staging rehearsal before public signup opens. Sign up, make a test payment, create and export a deck, then open its share link as a guest and leave a comment. Rehearse reverting to the previous app release and restoring the staging database from a backup.
- Q73 confirms a staffed support email, a short help center covering billing, credits, exports and sharing, self-service subscription cancellation, and support-handled account data export and deletion requests.
- Q74 confirms first-month metrics for checkout completion, time from the first generation request to the first deck export or share, generation failure rate and generation cost per completed deck. Include failed attempts in generation cost.

## 22. Shared SaaS testing questions

Source: `testing.md` in the canonical evidence backup. Its SHA-256 matches the registry. D-032 and `AGENTS.md` define the baseline test tools and rules. [Evidence registry](04-evidence/registry.md) · [Quality gates](01-decisions/D-032-quality-gates.md)

The user confirmed that infrastructure and test runs must protect the Neon Free compute allowance. The allowance is 100 CU-hours per project per month. Apply this constraint to Q75 and retain the process-only Render probe from Q47. See [D-023](01-decisions/D-023-persistence-and-storage.md).

- Q75 proposes using PGlite for compatible data-layer checks on pull requests and running the same Postgres version as production in a CI container for nightly checks and compatibility-sensitive pull requests. Use an isolated Neon staging project only for checks specific to Neon, including the relevant parts of the launch rehearsal. Test scheduling remains open.
- Q76 proposes testing the commercial SaaS access rules at the application and database boundaries. Decks, uploads, exports, billing and credits are private to the account by default. The owner manages billing and sharing and edits their own decks. A valid share grant gives a guest only its assigned view or comment permissions for one deck. Missing or revoked grants deny access. Test allowed actions, denied actions across accounts and decks, and database row-level security with the application role. Owner-controlled share-link revocation and the proposed test cases are open for confirmation.
- Q77 proposes verifying approved fakes for critical third-party integrations against a provider sandbox or documented contract, while routine CI uses the approved fakes at those boundaries.
- Q78 proposes extending the existing Stryker scope to billing and credit settlement, with existing threshold governance preserved.
- Q79 proposes deferring a separate hidden acceptance suite for launch and using reviewable acceptance tests tied to behavior requirements.
- Q80 proposes testing duplicate or out-of-order billing events and concurrent credit settlement with the existing fast-check and database integration tools. Formal models remain deferred.

The [index round 4 decisions](#index-round-4-decisions) resolve Q75–Q80 and extend mutation testing across the repo.

## 23. Reconcile the Notebench build plan with launch decisions

The user supplied two documents for review.

| Source | SHA-256 |
|---|---|
| [FINAL.md](03-spec/references/FINAL.md) | `13B96767E8072FC26155FBA9EE846F7F92D130578CA4AC15772BB7A97586A6AA` |
| [SLIDES.md](03-spec/references/SLIDES.md) | `381AFEBCE509A9452717848020046FD6C900F51DAA902D2F1E1801544C9E8B6D` |

- Q81 reaffirms [D-002](01-decisions/D-002-artifact-types.md). Slides ships first. Docs remains planned for later.
- Q82 requested a live check of the Gogonbutter catalog. On 2026-12-16, `GET /v1/formats` returned HTTP 200 and advertised 38 distinct conversion pairs across 11 input categories and 10 output formats. This verifies discovery. Authenticated extraction and handler assignments beyond the existing decisions remain open. See [D-016](01-decisions/D-016-converter-contract.md).
- Q83 adds standalone HTML to the launch outputs alongside editable PPTX, whole-deck PDF, per-slide PNG and a guest-comment share link. See [D-008](01-decisions/D-008-export-matrix.md).
- Q84 confirms 1920 × 1080 for production under the configurable default in [D-030](01-decisions/D-030-slide-stage-size.md).

## 24. Slides creation, editing and export fidelity

Sources: `SLIDES.md` in §23 and the [A2UI protocol documentation](https://a2ui.org/concepts/actions-and-functions/).

- Q85 confirms two creation modes at launch. Creative is the default and lets the AI design the deck from the brief. Template starts with a selected reusable design and preserves its locked brand and layout rules. Both modes use the same editor and exports.
- Q86 confirms AI-led clarification in chat through A2UI. The AI asks relevant questions based on the prompt and available source material, uses the answers, and produces a final outline before writing slides. Q90 settles the confirmation step in §25.
- Q87 replaces the proposed cover-first gate with live progress in the sidebar. Open the deck artifact automatically when slide generation starts. Show actual job status and completed slide previews as they arrive. Use skeletons for slides that are still being generated. The user did not prescribe slide generation order.
- Q88 confirms a full Slides editor with rich text, media, charts and editable chart data, shapes, positioning, resizing, and controls to add, reorder and delete slides. Keep AI revisions available. Artifact-level preview, sharing and export apply to the deck as a whole. Slides is an artifact type, a deck is one artifact, and slides are the individual pages in that deck.
- Q89 confirms browser PPTX export keeps objects editable where feasible, uses image layers for effects and may use a disclosed whole-slide image as a last resort. The editor shows edits, positions and sizes immediately as the owner types, places, drags or resizes an element.

## 25. Remaining launch decisions from the research audit

At the time of this audit, the workspace contained 48 research Markdown files and three text files. The triage identified 11 active sources, 17 superseded or out-of-scope sources, and 20 reference sources. This round groups the actionable findings across those sources. The six registered `pptx-flow` files were absent from the folder and the canonical backup, so the paused Q55–Q62 round could not be reconstructed verbatim. The supplied Slides plan and available deck research supplied the authoring and export questions below.

Q75–Q80 were open at this point and were later resolved in [index round 4](#index-round-4-decisions). The Neon Free budget constraint was already settled. The initial recommendations appear below, followed by the user's decisions on Q90–Q120.

### Generation and source content

- Q90. Show the editable final outline and a credit estimate. Start slide generation when the user selects Generate.
- Q91. Preserve completed slides when a job stops. Offer cancel and retry for unfinished slides. Reuse completed work and reconcile any in-flight attempt before repeating it.
- Q92. Start the verified language set with English, Hindi, Spanish, French and German. Include right-to-left languages when the editing and export tests pass.
- Q93. Preserve available source locations and attach citations to factual claims drawn from uploads or links. Flag unsupported claims and never fabricate citations.
- Q94. Make AI-initiated web research opt-in. A URL supplied by the user counts as source material.

### Imports and media

- Q95. Set configurable caps for file size, source count, pasted text and slides per deck. Use measured converter and generation capacity to choose the launch values and show them before the user starts.
- Q96. Prove the approved input workflows with representative files. For a YouTube video with unavailable captions, offer pasted transcripts. For a scan or screenshot, expose extraction or approximate reconstruction only through a tested handler and flag uncertain results.
- Q97. Preserve supported editable PPTX objects and label any object replaced visually. Require separate fixtures before promising native import of charts or SmartArt, retention of animations or `.potx` support.
- Q98. Offer user uploads, stock photos and optional AI-generated images at launch. Enable a generated-image provider after comparing quality, cost and commercial terms. Show the credit estimate before an image-generation request.

### Editor, presentation and export

- Q99. Start with a small original theme and template gallery and let owners reuse their own saved themes and templates. Defer a separate brand-kit manager.
- Q100. Use a curated font catalog with script coverage and export permissions. Report any font substitution that changes the exported design.
- Q101. Require rendered checks for clipping, missing assets and accidental text overlap. Attempt bounded repairs and surface unresolved defects per slide. Keep numerical quality scores out of the launch UI.
- Q102. Include editable tables, chart data, grouping, layers, rotation and alignment in the launch editor. Support speaker notes in the deck and PPTX.
- Q103. Save and autosave versioned changes. Allow undo of an entire AI revision and restoration of a saved version. Surface a version conflict when an older tab or stale AI response cannot be applied.
- Q104. Include a deck library with search, rename, duplicate and delete, plus full-screen presenting and keyboard navigation from the artifact or share viewer.
- Q105. Support a responsive dashboard and guest viewer, a desktop-focused editor, keyboard editing paths, focus states, alt text and reduced motion at launch.

### Sharing, identity and data

- Q106. Publish a saved revision through the share link. Let the owner explicitly publish updates to the same link after reviewing draft changes.
- Q107. Offer view and comment links. Let the owner opt into guest downloads. The initial proposal deferred link passwords, automatic expiry and per-link analytics switches. The decision below includes those controls. Q76 covers owner-controlled revocation.
- Q108. Launch with email and Google sign-in through Clerk. Require stronger authentication for privileged internal access.
- Q109. Keep customer sources and assets while the deck needs them. Expire temporary processing copies automatically. Document how support handles exports and deletion through active storage and backup expiry.

### Pricing, credits and cancellations

- Q110. Start with one paid monthly subscription and separate credit packs. Set prices and allowances after measuring real deck costs. Defer annual tiers and free generation.
- Q111. Show a credit estimate before billable AI work. Reserve up to the estimate and return unused credits when settling. Keep manual editing, viewing and ordinary exports outside the credit meter.
- Q112. Reset included plan credits at renewal and carry unused purchased credits forward, with clear balances.
- Q113. Reverse the credit charge for a verified failure in our service. Apply the existing confirmed-usage rule for user or provider failures. Release any still-unconfirmed reservation after a configured reconciliation deadline.
- Q114. Stop renewals at cancellation and retain access through the paid period. After expiry let customers view, download and delete existing decks, with new generation requiring an active subscription.

### Operations and first release

- Q115. Use defensive upload checks, generation spend limits, prompt and output moderation, and a report action on public share links.
- Q116. Give support limited, audited access to job status and billing corrections. Use the existing support channel for data requests. Keep private deck content outside routine support access.
- Q117. Start with one active deck generation per account. Use launch rehearsal results and cost headroom to choose production hosting capacity. Keep routine probes and CI off customer Neon compute. Monitor outages and keep a recovery runbook.
- Q118. Defer public REST and MCP access, browser or Office add-ins, embeddable viewers and a separate Ask Deck feature.
- Q119. Build and prove the complete paid Slides path in staging as the first milestone. Include A2UI intake, live generation, editing, sharing and all approved export formats.
- Q120. Use neutral internal names and choose the public display name before launch. Confirm whether the name in the attachments, Notebench, is the customer-facing name.

Implementation evidence still required includes authenticated converter routes, editable PowerPoint and offline HTML fixtures, export fidelity for the selected languages, job restart recovery, billing settlement, and the staging rehearsal. Use fixture results to derive performance and validation thresholds.

### User decisions on Q90–Q120

- Q90–Q93 approve the editable final outline and explicit Generate action, retrying unfinished slides, verification of the initial five languages before release, and source-grounded citations.
- Q94 approves built-in web research that searches beyond supplied URLs. Pasted links remain a source input. AI research can discover and read additional relevant public sources as part of deck creation. Search provider selection remains open.
- Q95 confirms limits are runtime configuration. Q96 uses the existing Xberg integration for PDF ingestion and the owner's DocConv OCR API for slide screenshots, per the PDF routing correction below. Verify the screenshot OCR contract with authenticated fixtures.
- Q97 keeps PPTX import conversion quiet when substituting a visual for an unsupported object. Keep supported elements editable. The separate PPTX export disclosure in Q89 applies to slide-wide image fallback on export.
- Q98 makes image sourcing automatic. If the user did not supply a suitable image and the slide needs one, the AI can choose stock or generate the asset. Provider selection stays in configuration and is not a customer-facing choice.
- Q99 approves a starter gallery and customer-created brand kits in addition to personal themes and templates. Q100 lets AI choose fonts and colors appropriate to the brief, with selected template and brand-kit locks applied. It does not require a fixed creative palette or font list.
- Q101 approves script-based render checks and bounded repair. Q102–Q104 approve the proposed editor tools, saved revisions and restore, deck library and full-screen presentation.
- Q105 requires the full artifact experience, including editing, to work smoothly on phones, tablets and desktop or laptop browsers. Keyboard access, reduced motion, focus and alt text remain part of the accepted proposal.
- Q106 gives owners control of which content guests can see. The exact granularity of guest visibility remains open. Q107 is recorded as supporting view and comment links, owner-controlled downloads, optional passwords and expiry, and per-link analytics controls.
- Q108 approves email and Google sign-in, with stronger authentication for privileged access. Q109 wants compact Markdown-backed PDF sources that preserve charts and graphs. Store Xberg's returned text as Markdown, with page anchors and any verified table or chart data and figure assets it supplies. Original-file retention and deletion windows remain open.
- Q110 selects three paid plans and retains separate credit packs. Q111 approves estimating and reserving credits for billable work, returning unused reservations on settlement, and keeping manual editing, viewing and ordinary exports outside the credit meter while entitled.
- Q112 rejects rollover for all unused credits, including purchased credits. Each grant expires at its configured cutoff. The exact expiry period for purchased packs remains open.
- Q113 referred to the billing rule then recorded in §§17–18. At that point, confirmed usage remained billable for failures attributable to the user or provider, and unknown usage went to reconciliation. Index round 6 later resolved the approved-estimate fallback and documented the remaining open cases. [Current billing decisions](#index-round-6-decisions)
- Q114 allows owners to view or delete their saved decks after paid access expires. Downloading, exporting, editing and using AI require active paid access.
- Q115 approves defensive upload checks, configurable input and spend limits, moderation and reporting. Q116 approves limited, audited support access. Q117 approves a configurable initial limit of one active deck generation per account and choosing production capacity from rehearsal results while preserving the Neon compute budget.
- Q118 includes Ask Deck in the initial Slides scope. Public API and MCP access, add-ins, embeds, and the Docs, Sheets, Markdown and standalone PDF offerings remain deferred. PDF export of a Slides deck remains part of the launch.
- Q119 confirms the complete paid Slides workflow in staging as the first implementation milestone. Q120 keeps the display name configurable and leaves the public name undecided.

See [index round 4](#index-round-4-decisions) for the decisions on Q75–Q80.

### DocConv routing follow-up

The live format catalog and OpenAPI returned HTTP 200 on 2026-12-16. They advertise DocConv content routes for DOCX, PPTX and XLSX and web rendering for public URLs. The [import spec](03-spec/import-export.md#import) records these per input. The public catalog check did not verify authenticated execution. CSV and YouTube captions still need separate handlers.

### PDF routing correction

The owner confirmed that PDF ingestion already uses Xberg. Use that integration for PDF uploads and DocConv's OCR API for slide screenshots. The earlier assignment of PDF uploads to DocConv OCR was incorrect.

## 26. Competitive feature matrix and gap analysis follow-up

This round compared the supplied feature matrix and gap analysis with the launch decisions. The research proposals and competitor quotas have no standing as launch requirements on their own.

### Confirmed decisions

- **Q121–Q122.** A single deck can combine uploads, pasted material and researched sources. Surface material contradictions in the evidence. Deck citations and source locators are retained. The proposed dedicated Sources panel is out of V1.
- **Q123–Q124.** Offer a preview and reuse of figures, diagrams and tables when the parser can reliably recover them. Preserve verified source values and cell references when available. To refresh a chart, the owner supplies the updated table in AI chat. Live spreadsheet syncing is deferred.
- **Q125.** Set configurable V1 ceilings of 500 pages per paginated source and 50 slides per deck. The other source limits remain configurable.
- **Q127–Q128.** Accept pasted meeting transcripts as text. Defer direct MP3 or MP4 transcription, meeting recording and Zoom capture. Defer direct Google Drive, Gamma and Tome integrations. Customers can supply supported downloaded files through the existing upload flow.
- **Q129.** Use Creative when the owner starts from a brief without choosing a template. Use Template when the owner selects one or supplies one in chat to use as a template. Content instructions to preserve wording and structure or adapt the narrative apply in either flow. Use the request and runtime configuration to choose the workflow.
- **Q130 and Q132.** Show contextual tools for the selected object, including text tools for text, image tools for images and Ask AI for the selection. AI can redesign a slide while retaining its content, or apply an explicit change to selected slides or the whole deck as one undoable revision.
- **Q133–Q134.** Defer a dedicated whole-deck translation command. Owners can save and reuse personal instructions or preferences for new briefs.
- **Q135–Q136.** Provide a brand kit editor so owners can create reusable visual assets and rules for future decks and PPTX output. An owner can supply a template in chat and ask AI to fill its fields from the data they provide. The editable deck uses the regular Slides editor.
- **Q137–Q138.** Provide image crop and reposition tools and an approved icon library for the owner and AI. Layout repairs can reflow or split content. Ask before dropping factual material and surface unresolved issues on the affected slide. The answer written as `q18` was interpreted as Q138 based on its position between Q137 and Q139.
- **Q139–Q140.** Stream actual customer-visible AI activity and the current stage through the Vercel AI SDK, including applicable source processing, research, outlining, image sourcing, slide writing and layout checks. Keep live previews in the artifact panel. The app selects models internally. A model picker is out of V1.
- **Q141–Q144.** Q141 refers to the existing owner-controlled guest visibility decision. Q142 confirms the owner can disable a share link. Q143 approves aggregate view analytics where enabled and defers per-slide drop-off and individual tracking. Q144 keeps transitions, embedded audio or video playback and narrated MP4 outside V1.
- **Q146–Q149.** Show available credits, upcoming expiry and per-action estimated and final charges. The proposed unauthenticated sample-deck demo is out of V1. Offer monthly and annual billing. Publish the purchase refund policy and handle requests through support. An automatic 14-day pro-rata refund is out of V1.
- **Q150.** This round specified charging confirmed usage and holding reservations with unknown usage. Index round 6 later set the approved-estimate fallback and recorded the remaining cases. [Current billing decisions](#index-round-6-decisions)

### Open decisions

- **Q126.** Optional side-by-side review of the original slide screenshot and editable reconstruction. A preview would let the owner compare the result with the upload after DocConv OCR.
- **Q131.** AI insertion of a new slide was open in this round and approved in [index round 4](#index-round-4-decisions).
- **Q135, Q141 and Q142.** Brand kit and template conflicts, guest visibility and publish updates were open in this round. See the [spec index grilling](#27-spec-index-grilling) for the subsequent decisions.
- **Q145.** Plan differentiation was deferred in this round. The owner later confirmed that the three plans share features and differ by allowances in [index round 6](#index-round-6-decisions).
- **Q151–Q152.** Batch generation of multiple decks and a separate brand compliance report were open in this round and deferred in [index round 4](#index-round-4-decisions).

## 27. Spec index grilling

### Index round 1 decisions

- **Q1.** Each artifact has one originating chat. A chat can contain multiple artifacts. Reopening an artifact from the library opens it in that chat. [Data model](03-spec/data-model.md#graded-rules)
- **Q2.** When the owner approves the outline, assign each planned slide a stable page ID. Use it to open a pending slide and retain it on retry. [Artifact routes](03-spec/page-map.md#artifact-routes)
- **Q3.** V1 supports one active share grant per artifact. [Link controls](03-spec/sharing-comments.md#link-controls)
- **Q4–Q5.** Publish updates explicitly to the existing link. Slides publication includes the whole saved deck revision. [Publishing](03-spec/sharing-comments.md#publishing)
- **Q6.** After confirmed first subscription checkout, go directly to deck creation with guidance in that screen. Keep pending and failed payments on checkout return. [Checkout](03-spec/page-map.md#access-and-checkout)
- **Q7.** Show conflicting brand kit and template locks in A2UI and let the owner resolve the conflict before generation. [Creating a deck](03-spec/product.md#creating-a-deck)
- **Q8.** Send guest reports to the staffed support inbox. Give authorized staff an audited action to disable guest access. [Shared artifact reports](03-spec/security.md#shared-artifact-reports)

### Index round 2 decisions

- **Q9.** Archive chats with saved artifacts while keeping their library routes available. Permanent chat deletion requires deleting its artifacts first. [Data model](03-spec/data-model.md#graded-rules)
- **Q10.** A duplicate deck receives a new artifact ID and new page IDs. [Data model](03-spec/data-model.md#graded-rules)
- **Q11.** A link to a removed slide in an accessible deck opens the first available slide and shows an explanation. [Artifact routes](03-spec/page-map.md#artifact-routes)
- **Q12–Q13.** Re-enabling an owner-disabled link restores access through its existing URLs. An owner's paid access expiry leaves existing share grants in effect and preserves the owner's ability to revoke access. [Link controls](03-spec/sharing-comments.md#link-controls)
- **Q14.** Guest views and downloads include every published slide. Speaker notes, chat history and original uploads stay private. [Publishing](03-spec/sharing-comments.md#publishing)
- **Q16.** On republish, keep comments attached to slides still in the deck. Comments from removed slides are available in owner-only history. [Comments](03-spec/sharing-comments.md#comments)

### Index round 3 decisions

- **Q17–Q18.** A duplicate opens in a new chat with the source deck's current saved editable content and fresh IDs. The copy starts private with its own revision history, share settings, comments and analytics. [Data model](03-spec/data-model.md#graded-rules)
- **Q19.** Guests see citations written on the slides in the viewer and guest downloads. Structured citation details stay in the workspace. [Publishing](03-spec/sharing-comments.md#publishing)
- **Q20.** A guest with comment access supplies a display name when submitting a first comment. Account creation is unnecessary. [Comments](03-spec/sharing-comments.md#comments)
- **Q21.** Only authorized staff can restore guest access after a staff action disables it. [Shared artifact reports](03-spec/security.md#shared-artifact-reports)
- **Q22.** Persist a chat on the first submitted message. The owner can reopen it before generating an artifact. [Data model](03-spec/data-model.md#graded-rules)
- **Q23.** A running job and retries of its unfinished work use the published configuration version recorded at job start. Configuration changes and rollbacks apply to new jobs. [Configuration rules](03-spec/config-reference.md#rules)

### Index round 4 decisions

Q24 remains open. It asks whether V1 includes a side-by-side view of an uploaded slide screenshot and the editable slide reconstructed from it.

- **Q25.** Let Ask AI insert one slide at a chosen position using the deck's sources and style. Insertion is one undoable revision and leaves existing slide IDs and content intact. [Slides editor](03-spec/product.md#artifact-controls-and-slide-editing)
- **Q26–Q27.** Defer multi-deck batch generation and the separate brand compliance report. Keep A2UI conflict resolution before generation and show unresolved layout issues on the affected slide. [Product scope](03-spec/product.md#exclusions)
- **Q28–Q29.** Run compatible PR checks on PGlite, use matching Postgres containers nightly and for compatibility-sensitive PRs, and reserve isolated Neon staging for Neon-specific checks. Verify access rules at both the API and database boundaries. [Verification](03-spec/testing.md)
- **Q30.** Use approved fakes for routine CI and verify changed integrations against a sandbox where available or the documented contract. The owner has Render and no provider sandbox. Record live checks that require development access. [Provider boundaries](03-spec/testing.md#test-environments-and-provider-boundaries)
- **Q31.** Apply Stryker across every first-party app and package, with every first-party test suite in the mutation testing plan and existing threshold governance. [Quality gates](01-decisions/D-032-quality-gates.md#decision)
- **Q32–Q33.** Use reviewable, requirements-linked launch acceptance tests. Use fast-check and real Postgres for duplicate and out-of-order provider events and concurrent credit settlement. Assert entitlements, balances, reservations and ledger entries. [Access and billing checks](03-spec/testing.md#access-and-billing-checks) · [Launch rehearsal](03-spec/testing.md#public-launch-rehearsal)

### Index round 5 decisions

- **Q34.** Run the full repo-wide Stryker suite in CI for every pull request and push. Local commits use the existing hooks. [Quality gates](01-decisions/D-032-quality-gates.md#consequences)

  The test placement changed during [Phase 1 grilling](#30-phase-1-monorepo-and-quality-baseline).
- **Q35.** Use approved payment fixtures in development. Require a provider-approved end-to-end test payment before public launch. [Launch rehearsal](03-spec/testing.md#public-launch-rehearsal)
- **Q36.** Keep original uploads private while a saved deck references them. Delete temporary processing copies after 24 hours. [Source retention](03-spec/import-export.md#source-retention)
- **Q37.** Verify editing, publishing and downloads on iPhone Safari, Android Chrome, and current desktop Chrome, Edge, Firefox and Safari. [Launch browsers](03-spec/testing.md#launch-browsers)

### Index round 6 decisions

- **Q38.** All three plans include the same editor, templates, brand kits, exports and sharing. Plans differ by credit allowances and usage limits. [Billing](01-decisions/D-025-billing.md#consequences)
- **Q39.** For each tier, annual billing costs less than twelve monthly payments and still grants included credits monthly. Exact prices remain open. [Billing](01-decisions/D-025-billing.md#consequences)
- **Q40–Q41.** Require an estimate and approval for deck generation, AI slide insertion, AI revisions and Ask Deck. A2UI clarification, source research and outline drafting before Generate are included under configured plan limits. [Billing](01-decisions/D-025-billing.md#consequences)
- **Q42.** A purchased pack's expiry is measured from its purchase date independently of subscription renewal. Show it before purchase and in the wallet. The duration remains open. [Billing](01-decisions/D-025-billing.md#consequences)

- **Q43.** When a completed action has no usage report, automatically charge the credit estimate the owner approved at the start. If confirmed usage is available at settlement, use it. [Billing](01-decisions/D-025-billing.md#consequences)
- **Q43 follow-up.** A failed generation that incurred provider costs still incurs a credit charge. Use the approved estimate if the usage amount is missing. Release the full hold if there was no provider cost. If it is unknown whether a failed job incurred any provider cost, or if the owner cancels and usage is missing, settlement remains open. [Billing](01-decisions/D-025-billing.md#consequences)

## 28. Phase 0 scope and billing sign-off

- Approved the existing V1 scope and the three-tier draft test catalog. Plans, prices, billing intervals, credit grants and credit packs are versioned runtime configuration. Both billing intervals grant credits monthly. [Phase 0 record](03-spec/phase-0-readiness.md)
- Use USD as the default and use the configured billing currency for the buyer's country when a currency override exists. [Billing decision](01-decisions/D-025-billing.md)
- Reaffirmed the adopted deployment split. Render runs the Fastify API. Cloudflare Workers hosts Astro and Vite/React. [Final stack](finalstack.md)
- Assigned initial responsibility for provider access, finance, policy and support to the project owner. Phase 0 scope and readiness planning passed on 2026-12-16. [Phase 0 readiness record](03-spec/phase-0-readiness.md)

## 29. Customer and operator readiness

- **Q6.** Before staging, prepare a recovery email outside the Slides domain, backup MFA and a private inventory of critical provider accounts. Rehearse operator recovery. [Phase 5](03-spec/spec-plan.md#phase-5-environments-ci-and-staging-skeleton)
- **Q7.** Honor the agreed price, currency and monthly credits for the paid term. Apply new catalog values to new purchases and disclose changes before renewal. [Billing](01-decisions/D-025-billing.md#consequences)
- **Q8.** On a full refund or confirmed payment reversal, remove unused credits tied to that purchase with an auditable entry, preserve settled charges and derive access from remaining valid purchases. Spent credits create no customer debt. [Billing](01-decisions/D-025-billing.md#consequences)
- **Q9.** Use public-safe queries for external research. Show the query and obtain approval before sending private source details that are necessary for the search. Verify provider retention and use terms before processing real customer material. [Source privacy](03-spec/security.md#customer-content-and-external-research)
- **Q10.** Pause new AI work on provider outage or spend-limit exhaustion before reserving credits. Settle in-flight work and keep healthy deck features available under the existing access rules. [Job execution](01-decisions/D-026-jobs-and-progress.md#consequences)
- **Q11.** Run guided usability sessions with five representative users on real, non-sensitive presentation briefs. Observe at least one substantive edit and an export or share, and record friction and rework. [Launch rehearsal](03-spec/testing.md#public-launch-rehearsal)
- **Q12.** After restoring an older database, reconcile payments and credit holds before reopening checkout and AI. Verify that revoked links and deleted decks remain unavailable before resuming guest access. [Recovery rehearsal](03-spec/testing.md#recovery-rehearsal)

## 30. Phase 1 monorepo and quality baseline

- Use native Windows and Linux for initial verification. Pin Node.js 26.15.0 LTS, pnpm 12.29.0, and TypeScript 7.0.2. Use TypeScript 7 as the sole typechecker and check thin Astro templates through the build and browser smoke. [Approved baseline](03-spec/phase-1-monorepo-and-quality-baseline.md#approved-baseline)
- Smoke-test the public home and help pages, workspace shell and API process-status response. The project owner reviews the initial protected configuration. The pull request that completes Phase 1 must pass its full gate. [Phase 1 gate](03-spec/spec-plan.md#phase-1-monorepo-and-quality-baseline)
- Promote the repository's `stage` branch to `main` through a pull request. Run the Phase 1 tests, full Stryker and diff coverage locally. Use GitHub Actions for fast source checks and promotion validation. [Branch and merge policy](03-spec/phase-1-monorepo-and-quality-baseline.md#branch-and-merge-policy)
- Apply the agreed A, C and F rules. A6 reports a warning and blocks the check. The changed-file mutation score and changed-branch coverage each have a 90% minimum. Review surviving mutants, failing and passing test evidence, and changes to existing assertions in the pull request. [Complexity and size](03-spec/phase-1-monorepo-and-quality-baseline.md#complexity-and-size) · [Dead code](03-spec/phase-1-monorepo-and-quality-baseline.md#dead-code-and-leftovers) · [Tests](03-spec/phase-1-monorepo-and-quality-baseline.md#tests)

## 31. Lectern product direction and V1 scope

- Lectern is the current name for a general-purpose AI artifact workspace. Presentations are the first priority, with Docs next after the PPTX work. The broader direction includes PDF, Sheets and UI design artifacts. The exact Docs release milestone and the PDF and Design workflows still need a decision. [Product identity](01-decisions/D-001-product-name.md) · [Spec 2](03-spec/spec-plan.md#spec-2-v1-scope-and-positioning)
- V1 targets a global audience and uses paid-only owner access without a free tier or trial. Spec 26 owns the supported buyer countries and currencies. [Billing](01-decisions/D-025-billing.md) · [Launch markets](03-spec/spec-plan.md#spec-26-launch-markets-pricing-and-finance)
- The public site includes the full V1 page set, including features, templates, use cases and examples, contact, policies, status and changelog. [Public page map](03-spec/page-map.md#public-website-and-help)
- Spec 2 omits product-success metrics and the first-month measurement requirement. Use the agreed scope as the basis for functional launch acceptance. [Spec 2](03-spec/spec-plan.md#spec-2-v1-scope-and-positioning)

## 32. Phase 2 shared packages

- Keep the workspace bootstrap and process liveness independent of Neon. Run local development with explicitly supplied local settings and real services. Use Docker Postgres for persistent local workflows and the same database-generated IDs as staging. [Phase 2 gate](03-spec/spec-plan.md#phase-2-shared-packages) · [Persistence](01-decisions/D-023-persistence-and-storage.md)
- Build one common Artifact lifecycle across the artifact types. Share links and export controls are common capabilities. Each artifact type supplies the formats it can export. Apply the existing publication and guest-access rules. [Artifact types](03-spec/artifact-types.md) · [Sharing](03-spec/sharing-comments.md)
- An artifact's type is fixed at creation. Each type supplies its own editor and viewer. An owner who wants a different type creates a new artifact. Use `contentId` in the workspace and guest routes for the type-specific content locator. [Artifact model](03-spec/data-model.md) · [Artifact routes](03-spec/page-map.md#artifact-routes)
- Define ID contracts in Phase 2. Verify database-generated UUIDv7 IDs with the first real local Postgres insert in Phase 3. [Phase 3 gate](03-spec/spec-plan.md#phase-3-database-and-storage)
- Adopt the Base UI variants of shadcn/ui, shadcn AI Elements patterns and Lucide icons. Review UI SDK against concrete interactions where it can replace custom UI behavior. [UI decision](01-decisions/D-027-editor-and-ui-libraries.md)
- Approve eight new Phase 2 packages, including the dedicated `@acme/artifacts` and shared `@acme/config`, bringing the workspace package count to eleven. Each app supplies its own environment inputs to the shared configuration boundary. Implement the first useful contracts and behaviors, then extend them in their owning feature specs. Keep fixtures with their consumers. [Phase 2 package inventory](../.scratch/phase-2-shared-packages/spec.md#phase-2-package-inventory)
- Build `@acme/db`, `@acme/auth`, `@acme/email` and `@acme/security` with the persistence, identity, transactional email and security workflows that need them. [Packages in later phases](../.scratch/phase-2-shared-packages/spec.md#packages-in-later-phases)
- Use `127.0.0.1` for local URLs and environment-supplied addresses for deployed apps. Default to the production profile and select local settings explicitly. Local runs use real services and both profiles report invalid settings. Supply the app display name and artifact catalog to both Astro and Fastify through shared validation. Read settings at build or startup until runtime publication arrives in Phase 4. [Config package decisions](../.scratch/phase-2-shared-packages/spec.md#config-package-decisions)
- Limit the Phase 2 workspace bootstrap to the app display name and available artifact types, with a key and label for each. Load pricing and subscription plans separately when billing ships. [Configuration reference](03-spec/config-reference.md#phase-2-configuration)
- Use better-result for typed results in `@acme/errors`, Zod for boundary validation, oRPC for typed public errors, Fastify for request context and Pino for structured logs. Lectern defines its own error vocabulary and public response fields. [Error handling stack](../.scratch/phase-2-shared-packages/spec.md#error-handling-stack)
- Show approved English error messages and actionable recovery in the UI. Keep internal diagnostics server-side and correlate API failures by request ID. Allow up to four automatic retries for transient outbound GET failures within the shared deadline. [Error handling and recovery](03-spec/error-handling.md)
- Phase 2 `@acme/http` supports JSON and empty `204` responses. Provider adapters supply Zod response schemas. `safeFetch` returns typed transport failures without raw provider messages. Add streaming and file transfers with their first consumers. [Outbound HTTP scope](../.scratch/phase-2-shared-packages/spec.md#outbound-http)
- Use a validated workspace API origin and restrict cross-origin access to the configured workspace origin. Generate internal OpenAPI as a build artifact and verify its workspace operation and error schema in CI. Keep workspace settings input-free and verify malformed input using a test-only procedure in the real stack. [Workspace API contract](../.scratch/phase-2-shared-packages/spec.md#workspace-api-contract)
- Start `@acme/ids` with distinct user, tenant, organization and artifact types and UUIDv7 validators. Test parsing and type separation in Phase 2. Keep provider and request IDs in their owning boundaries and verify Postgres-generated IDs in Phase 3. [Domain IDs](../.scratch/phase-2-shared-packages/spec.md#domain-ids)
- Evaluate authorization by action and trusted server context, with denial by default. Test owner and guest cases in Phase 2, then verify enforcement with the real integrations. Keep typed denial reasons internal and return the same public unavailable response for private and missing artifacts. [Authorization](../.scratch/phase-2-shared-packages/spec.md#authorization)
- Phase 2 defines shared Artifact and revision contracts and tests stable identity, fixed type, and saved versus published revision behavior. Spec 14 adds opt-in Live updates for successfully saved edits. Manual publication stays the default, and open guest viewers refresh automatically in either mode. [Artifact contracts](../.scratch/phase-2-shared-packages/spec.md#artifact-contracts) · [Publishing](03-spec/sharing-comments.md#publishing)
- Keep one shared set of shadcn/Base UI controls, tokens, styles, and icons in `@acme/ui`. Astro/Starlight and the React workspace reuse those assets where applicable. Verify shared interactions in Storybook and workspace recovery in Playwright with Fastify and no Postgres. [UI reuse](../.scratch/phase-2-shared-packages/spec.md#ui-reuse)
- Include the full official shadcn/ui component catalog in Phase 2 using the Base UI configuration. Preserve the full Button API and use the official compositions for recipe entries. [UI reuse](../.scratch/phase-2-shared-packages/spec.md#ui-reuse)
- Adopt Authorship as Lectern's app theme. Support Light and Dark with `system` as the default preference. Use one shared `@acme/ui` stylesheet with semantic colors supplied by `@acme/config`. Use Slate for `--chart-2` and Warm Taupe for `--chart-3` in app charts. Slide and export charts use deck-theme tokens. [Design spec](design.md)

## 33. Phase 4 API foundation and runtime configuration

### Round 1 decisions

- **Q2.** Public bootstrap and process liveness leave Neon idle. Serve the last validated published public projection while Postgres is unavailable. Use validated deployment settings on an installation that has never published. Return a typed unavailable error when an installation has published and its public projection cannot be recovered. Invalid stored settings block their use, and administrative writes require the authoritative store. Keep routine development and test traffic off hosted Neon to preserve the 100 CU-hour monthly project budget. [Configuration reference](03-spec/config-reference.md) · [Neon budget](01-decisions/D-023-persistence-and-storage.md#neon-free-compute-budget)
- **Q3–Q4.** Build the configuration commands and shared staff permission policy. Prove them in an explicitly enabled local harness with a server-supplied actor and denial cases. Deployed operator access and `/admin/config` follow verified staff identity in Phase 6. Validate and review a complete candidate against the active version before publishing. Require reload after a competing publication changes that version. Saved drafts and approval queues are outside the Phase 4 workflow. [Runtime configuration](03-spec/spec-plan.md#spec-18-runtime-configuration-and-admin-controls)
- **Q5.** Rollback creates a new published settings version from a retained version after validation under the current schema. Record the actor, prior active version, source version, resulting version and reason in the audit history. Existing work and retries of unfinished work can still resolve their original version. [Glossary](../GLOSSARY.md) · [Configuration rules](03-spec/config-reference.md#rules)
- **Q6.** Use configuration publication as the real idempotent operation in the local API proof. Commit the version, audit entry and replay receipt together. Prove concurrent duplicates, changed input and revoked permissions. The first workflow that delivers an event to a consumer owns its outbox and dispatcher. [Persistence contracts](03-spec/persistence-contracts.md)
- **Q7–Q8.** Prove the signed webhook boundary with an approved local fixture, original request bytes and a durable effect in Postgres. Leave provider-specific verification and event scope with the owning integration. Prove that a reconnect with a missed event or expired cursor restores authoritative current state, and polling reads the same state. The jobs and comments workflows own their event history and retention needs. [Internal API and events](03-spec/spec-plan.md#spec-20-internal-api-events-and-provider-contracts)
- **Q9.** Use generated HTTP routes from the shared contract on a disposable stack for local Schemathesis checks. Keep the schema internal and record the first reviewed OpenAPI baseline for subsequent oasdiff comparisons. [Phase 1 quality handoff](../.scratch/phase-1-monorepo-and-quality-baseline/spec.md)

### Round 2 decisions

- **Q1.** Publish the product display name and the Authorship Light/Dark palette for the public site and workspace. Publish artifact labels and availability for the workspace catalog, preserving the stable type keys. The next page load reflects the change without rebuilding either app. Keep the workspace bootstrap projection limited to the name and available artifact types, and deliver the palette separately. Billing and AI have no running app workflows in the Phase 3 checkout and join publication with their owning phases. [Configuration reference](03-spec/config-reference.md) · [Design spec](design.md)
- **Q10.** Keep Postgres authoritative for publication and history. Phase 4 uses a durable local copy of validated public settings and proves recovery by restarting Fastify with Postgres stopped. Phase 5 verifies the hosted storage choice. [Hosting and deployment](03-spec/spec-plan.md#phase-5-environments-ci-and-staging-skeleton)
- **Q11.** Check permission to view configuration history, publish settings and roll back settings separately. The local harness proves an actor with history access is denied both write actions. Phase 6 assigns these permissions to verified staff. [Runtime configuration and admin controls](03-spec/spec-plan.md#spec-18-runtime-configuration-and-admin-controls)
- **Q12.** Retain all published settings versions, configuration audit entries and publication replay receipts in Phase 4. Revisit retention when real jobs can reference versions. [Configuration rules](03-spec/config-reference.md#rules)

### Round 3 decisions

- **Q13.** When Postgres commits a publication but the public copy cannot be updated, return a retryable public update pending result. Continue to serve the previous validated public copy. An authorized retry with the same key repairs public delivery without a second publication or audit entry. A retry for an older version leaves a newer public copy in place. Use explicit recovery without periodic database polling. [Public settings delivery ADR](02-adr/0010-public-settings-without-postgres.md)
- **Q14.** Fresh local setup explicitly initializes the public copy from validated deployment settings. A missing or invalid copy on later startup returns a typed unavailable error for public settings. Liveness still reports process status. [Phase 4 specification](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md)
- **Q15.** Keep the Astro site static. Apply the published display name and Authorship palette in the browser on page load. The initial static HTML retains build-time branding. [Phase 4 specification](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md)
- **Q16.** Allow zero available artifact types and show a workspace empty state. Availability governs the catalog and future new creation. Existing artifacts and share links continue to use their access policies. [Phase 4 specification](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md)


