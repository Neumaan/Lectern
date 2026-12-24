# Product

Lectern is a general-purpose AI workspace for creating and editing artifacts. Presentations are its first priority. A deck opens in its chat's artifact panel and has a separate URL for the guest viewer. [Product scope and positioning](../.scratch/phase-0-scope-and-readiness/spec.md#spec-2-v1-scope-and-positioning) · [Artifact routes](../.scratch/phase-8-public-website-and-onboarding/spec.md#artifact-routes)

## Scope

- Slides is the sole phase-one artifact type. Docs, Sheets, Markdown and a standalone PDF offering are deferred.
- Customers see a capability when it launches. Navigation and creation controls show the released product scope.
- The phase-one interface is English. Verify English, Hindi, Spanish, French and German as the initial deck languages. Enable right-to-left deck languages after their editing and export checks pass.
- Phase one opens with public signup, three paid plans, monthly and annual billing, and separate credit top-ups through self-service Dodo checkout. It includes upload-based deck generation, editable PPTX, whole-deck PDF, per-slide PNG, standalone HTML and a share viewer with guest comments.
- Each launch account has a single owner who holds the subscription and owns the decks. Team seats, shared ownership and organization billing are deferred.
- A PowerPoint upload can also become a reusable theme or an editable Slides deck. Imported editable decks can be saved as reusable templates.
- Users can edit artifacts; the AI creates and revises them.
- Guests can comment when the share grant allows it. Editing is an owner capability.
- Owners can enable aggregate view analytics on the share grant.

## Creating a deck

- Use Creative when the owner starts from a brief without a template. Use Template when the owner selects one or supplies one in chat for that purpose. In either flow, chat instructions can ask the AI to preserve supplied wording and structure or adapt the narrative. Owners can save personal instructions and preferences for later briefs.
- Launch with starter themes and templates. Owners can create reusable visual rules and assets in the brand kit editor and use them in future decks and PPTX exports. The AI chooses colors and fonts and applies the selected brand and template locks. An owner can provide a template in chat and ask the AI to populate its fields from supplied data, then open the completed draft in the Slides editor.
- If the selected brand kit and template lock the same property to different values, show the conflict in A2UI before generation. Show both values and let the owner change the selection to resolve the conflict before spending generation credits.
- The AI can combine uploads, pasted material, supplied links and public web research in one deck. Preserve available source locations and cite sourced claims in the deck. Surface material contradictions and flag unsupported factual claims.
- The AI uses A2UI controls in chat to ask relevant follow-up questions. Clarification, source research and outline drafting before **Generate** are included under the paid plan's usage limits. Show the editable final outline and credit estimate. Writing slides starts when the customer selects **Generate**. [Billing and metering](../.scratch/phase-7-billing-and-credits/decisions.md#consequences)
- Stream the workflow's real stage and current activity through the Vercel AI SDK, including applicable source processing, research, outlining, asset sourcing, slide writing and layout checks. When slide writing starts, open the deck artifact in the sidebar and render completed slides as they arrive. Pending slides can use skeletons until their previews are available.
- Preserve completed slides when generation stops. Let the customer cancel remaining work or retry unfinished slides. When a slide needs an image and a suitable upload is unavailable, source or generate an image automatically.

## Artifact controls and slide editing

Slides is the artifact type. Each deck is one artifact, and each slide is a page in that deck. The artifact panel provides preview, sharing and export for the whole deck. The Slides editor handles the content and layout of individual pages.

- Add and format text, add or replace media, crop or reposition images, edit tables and chart data, insert and style shapes, and write speaker notes. Use an approved icon library. Show object-specific tools and Ask AI when the owner selects content.
- Move, resize, rotate, group and align elements and change their layer order. Typing, placing and transforming elements updates the canvas throughout the interaction.
- Add slides from a blank slide or a layout, reorder and delete slides, and use undo and redo. AI can revise a selection or slide, redesign its layout while retaining its content, and apply an explicit change to selected slides or the deck. Autosave versioned edits and let the owner restore a saved version or undo an entire AI revision.
- Ask AI can insert one new slide at a chosen position using the deck's sources and visual style. The insertion is one undoable revision. Existing slides keep their IDs and content.
- Include Ask Deck for questions about deck content, with answers that point to relevant slides. The deck library supports search, rename, duplicate and delete. The artifact and guest viewer support full-screen presenting and keyboard navigation.
- Make the full artifact experience, including direct editing, work smoothly on phones, tablets, laptops and desktops. Support keyboard editing, visible focus, alt text and reduced motion.
- After paid access expires, the owner can view or delete existing decks and revoke guest access. Owner downloads, exports, editing and AI require active paid access. [Sharing controls](../.scratch/phase-13-exports-publishing-and-comments/spec.md#link-controls)

## Exclusions

- Sites and Design artifacts, including the artboard canvas.
- Real-time multi-user editing.
- Google Slides export.
- A dedicated Sources panel, a dedicated whole-deck translation command, slide transitions, embedded audio or video playback and narrated MP4 export.
- Multi-deck batch generation and a separate brand compliance report are deferred.
- A converter service built by this project. The converter already exists and is used as a tool.
- Public API and MCP access, add-ins and embeddable viewers are deferred.

## Operating principles

- Everything is runtime configuration, edited in an admin interface and validated on read. A change needs no redeploy.
- Rendering and PPTX generation run in the user's browser wherever possible.
- Configurable runtime limits allow the 512 MB main-process budget to be raised later.

## Launch support and metrics

- Complete the [staging rehearsal](testing.md#public-launch-rehearsal) before opening public signup.
- Staff a support email and publish a short help center covering billing, credits, exports and sharing.
- Offer self-service subscription cancellation. Publish the purchase refund policy. Handle refund requests and account data export and deletion requests through support.
- See [Spec 30](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-30-launch-analytics) for launch instrumentation.

Decisions: [D-002](../.scratch/phase-2-shared-packages/decisions.md#d-002--four-artifact-types), [D-003](../.scratch/phase-0-scope-and-readiness/decisions.md#d-003--pdf-is-an-export-format), [D-004](../.scratch/phase-2-shared-packages/decisions.md#d-004--no-design-artifact-type), [D-005](../.scratch/phase-9-chats-artifacts-and-library/decisions.md#d-005--standalone-app-with-artifact-panel), [D-006](../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics), [D-009](../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration), [D-010](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-010--browser-first-rendering-with-the-existing-converter).

## Slides V1 features

V1 is a general-purpose commercial web app for creating, editing, presenting and sharing decks. Slides is the launch artifact type. A deck is a saved artifact containing individual slides. The artifact panel in chat provides deck-wide preview, presentation, sharing and export. The Slides editor changes what is on each slide. This document records launch scope and the checks still needed before release. [Product spec](#product) · [Artifact scope](../.scratch/phase-2-shared-packages/decisions.md#d-002--four-artifact-types)

### Accounts, billing and credits

- **Public signup and sign-in.** Sign up directly and use email or Google sign-in. Each account has one owner who holds the subscription, manages billing and owns the decks. [Authentication](../.scratch/phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [Launch decisions](archive/research/early-grilling.md#21-saas-launch-checklist-questions)
- **Plans and top-ups.** Choose from three paid plans that share the same authoring and sharing features and differ by allowances. Annual billing costs less than twelve monthly payments and still grants credits monthly. Buy separate credit packs through self-service Dodo checkout. Verified payment events apply entitlements and credits once. [Billing](../.scratch/phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering)
- **Usage and expiry.** Show available credits, upcoming expiry, and estimated and final charges per AI action. When confirmed usage is available, charge that usage and release any unused reserved credits. Use the approved estimate if usage is missing for a completed action or a failed generation that incurred provider costs. Viewing, manual editing and ordinary exports use no credits while the owner has access. Unused plan and pack credits expire at their configured cutoff, shown before purchase. [Billing](../.scratch/phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering)
- **Cancellation and expired access.** Owners can cancel renewal themselves and keep access through the paid period. After expiry, owners can view or delete existing decks and revoke guest access. Editing, owner downloads, exporting and using AI require active paid access. [Billing](../.scratch/phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [Sharing controls](../.scratch/phase-13-exports-publishing-and-comments/spec.md#link-controls)

### Inputs and research

| Input | V1 behavior |
|---|---|
| Topic or short prompt | Use the brief to plan and generate a new deck. |
| Pasted text | Use the text directly as source material, including pasted meeting transcripts and data tables supplied in AI chat. |
| PDF | Use the existing **Xberg** integration for text-based and scanned PDFs. Verify both against representative files. |
| Word | Use DOCX text and structure as source material. DocConv advertises extraction. Legacy `.doc` needs a separate integration. |
| PowerPoint | Use PPTX as source material, save its design as a reusable theme, or import it as an editable deck and optionally save it as a template. Content extraction and editable layout import are separate workflows. |
| Excel or CSV | Use spreadsheet values and tables for slide content and editable charts when verified values are available. DocConv advertises XLSX extraction. CSV is in scope and needs its own handler. |
| Website link | Read the supplied public page as source material through the web research workflow. |
| YouTube link | Use available captions or a transcript. Offer pasted transcripts when captions are unavailable. The caption handler still needs to be selected and verified. |
| Slide screenshot | Use the existing **DocConv OCR API** for text and layout. Use returned positions to reconstruct editable content where supported. Verify the authenticated OCR response against screenshots. |

The raw-source catalog also targets HTML, Markdown, EPUB, ODT, ODS and ODP. Read Markdown as source text. DocConv advertises HTML and EPUB extraction, and the OpenDocument formats still need a verified conversion and extraction path. Configure acceptance per input. V1 ceilings are **500 pages per paginated source and 50 slides per deck**. [Import spec](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#import) · [Import decision](../.scratch/phase-10-sources-themes-and-brand-kits/decisions.md#d-007--nine-import-sources) · [Converter catalog](../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract)

- **Research and multiple sources.** Combine uploads, pasted material, supplied links and new public web research in one deck. Cite sourced factual claims and preserve available page, slide, cell or URL references. Surface material contradictions and flag unsupported claims. [Product spec](#creating-a-deck) · [Research decisions](archive/research/early-grilling.md#26-competitive-feature-matrix-and-gap-analysis-follow-up)
- **Compact source records.** Store returned PDF and screenshot text as Markdown with page anchors or region coordinates when supplied. Preserve verified table cells and chart series as structured data. Link extracted figures and keep their visual evidence when values are unavailable. Ask for the underlying values if the owner wants an editable chart from such a figure. [PDF and screenshot ingestion](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#pdf-and-screenshot-ingestion)
- **Recovered assets and chart updates.** Preview and reuse figures, diagrams and tables when the source handler can reliably recover them. Keep verified chart values and available cell references. The owner can refresh a chart by providing an updated table in AI chat. [Recovered assets and chart data](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#recovered-assets-and-chart-data)
- **PowerPoint import fidelity.** Preserve supported text, images, shapes and tables as editable elements. Use visual replacements where needed to retain the layout of unsupported objects. [Import spec](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#imported-layouts-and-missing-source-text) · [PowerPoint import design](tech-stack.md#powerpoint-import-design)

### AI deck creation and live progress

- **Chat intake.** Describe the presentation and supply optional sources or preferences such as audience, tone, language, slide count and visual direction. Save personal instructions for reuse. The AI asks relevant follow-up questions using A2UI controls and uses the answers to build the plan. [Product spec](#creating-a-deck) · [A2UI decision](../.scratch/phase-2-shared-packages/decisions.md#d-020--frontend-frameworks)
- **Creative and Template flows.** Start with a brief to use Creative. Select a template or supply one in chat to use Template. Ask the AI in chat to preserve supplied content or adapt it, or give it a template and data to fill its fields. Both flows use the same editor and exports. [Product spec](#creating-a-deck) · [Creation decisions](archive/research/early-grilling.md#26-competitive-feature-matrix-and-gap-analysis-follow-up)
- **Themes, templates and brand kit editor.** Start from a built-in gallery, reuse saved themes and templates, or use the brand kit editor to create visual assets and rules reusable across decks and PPTX output. Resolve conflicting template and brand locks in A2UI before generation. [Product spec](#creating-a-deck) · [Glossary](../GLOSSARY.md#language)
- **Automatic visuals.** Use suitable uploaded imagery. When a slide needs an image and the owner has supplied none that fits, use licensed stock or generate an image automatically. The app chooses the provider internally. [Media decision](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters)
- **Review before generation.** Use the plan's included clarification, research and outlining to prepare the deck. Edit the final outline and review the credit estimate. Slide writing starts when the owner selects **Generate**. [Product spec](#creating-a-deck)
- **Live AI activity and slide previews.** Use the Vercel AI SDK to stream the real stage, what is happening and useful outcomes as work occurs. This includes source processing, research, outlining, image sourcing, slide writing and layout checks when those stages run. Open the artifact sidebar when slide writing starts and render each completed preview as it arrives. Restore the current stage and saved slides on reconnect. The app chooses models automatically. [Jobs and progress](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress)
- **Cancel, retry and recover.** Let the owner stop remaining work and retry unfinished slides while keeping completed slides. Recover eligible jobs after restarts and reconcile ambiguous model attempts before retrying those attempts. The initial limit is one active deck-generation job per account and is configurable. [Jobs and progress](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress)
- **Layout quality checks.** Run scripts to detect clipping, missing assets and unintended text overlap. Reflow or split content when needed, ask before dropping factual material and show remaining issues on the affected slide. [Slide format and checks](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index) · [Verification](testing.md#slides-creation-and-editing-checks)
- **Language.** The V1 interface is English. Owners can choose the deck language independently of the interface and regional formatting. English, Hindi, Spanish, French and German are the first deck languages to verify. Enable right-to-left languages after editing and export checks pass. [Product spec](#scope) · [Localization settings](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#configuration-reference)

### Editing, library and presenting

- **Rich slide objects.** Add and format text, insert or replace media, crop and reposition images, add and style shapes, edit tables and chart data, and write speaker notes. Use the approved icon library. Show contextual controls and Ask AI for the selected object. [Product spec](#artifact-controls-and-slide-editing) · [Editor decision](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries)
- **Direct canvas editing.** Place, drag, resize, rotate, group, align and reorder layers. Show typing and placement in real time, including position and size throughout a gesture. Each completed drag or resize is one undoable change. [Editor decision](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries)
- **Slide management and AI revision.** Add blank or layout-based slides, reorder or delete slides and undo or redo edits. Ask AI to insert one slide at a chosen position, change a selection, revise a slide, redesign a layout while keeping its content, or apply an explicit change across selected slides or the deck. Autosave versioned edits, restore saved versions and undo an entire AI revision as one change. Surface conflicts from a stale tab or AI reply. [Product spec](#artifact-controls-and-slide-editing) · [Versioning](../.scratch/phase-3-database-and-storage/spec.md#data-model-principles)
- **Ask Deck.** Ask questions about a deck and get answers that point to relevant slides. [Product spec](#artifact-controls-and-slide-editing)
- **Chat, library and presentation.** Save a chat at its first submitted message. Find and reopen saved decks in their originating chat. Rename or delete decks, or duplicate the current editable content into a new chat with fresh IDs. Preview and present full-screen with keyboard navigation from either the artifact panel or guest viewer. [Workspace routes](../.scratch/phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Data model](../.scratch/phase-3-database-and-storage/spec.md#graded-rules)
- **Responsive and accessible.** Support the full artifact experience, including direct editing, on phones, tablets, laptops and desktops. Keep the default 1920 × 1080 stage and adapt the viewport and controls for touch, pointer and keyboard. Support visible focus, alt text and reduced motion. [Editor decision](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries) · [Stage size](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-030--slide-stage-size) · [Product spec](#artifact-controls-and-slide-editing)

### Sharing and downloads

- **Guest links and comments.** Publish every slide in a saved deck revision. The artifact has one active share grant with manual publishing by default and opt-in Live updates for saved edits. Open guest viewers pick up published revisions without a reload. Guests with comment access provide a display name. Comments update live, with polling as a fallback. [Sharing spec](../.scratch/phase-13-exports-publishing-and-comments/spec.md#sharing-comments-and-analytics) · [Artifact share route](../.scratch/phase-8-public-website-and-onboarding/spec.md#guest-sharing)
- **Per-link settings.** Set a password or expiry, choose whether guests can download, toggle aggregate view analytics and disable links. [Link controls](../.scratch/phase-13-exports-publishing-and-comments/spec.md#link-controls)

| Output | V1 behavior |
|---|---|
| Editable PowerPoint (`.pptx`) | Export in the browser using editable text, shapes, tables and native charts where supported. Include speaker notes. Use image layers for complex effects and identify any slide that required a whole-slide image. |
| Whole-deck PDF | Export the rendered presentation through the existing HTML-to-PDF converter. |
| Per-slide PNG | Render one PNG directly from the selected slide's HTML. |
| Standalone HTML | Download the saved deck with the styles and assets needed to open it offline. |
| Share link | Open the published revision in the web viewer with the link's approved permissions. |

Owner exports use the selected saved revision. The guest viewer and enabled guest downloads use the published revision and include citations written on the slides. Speaker notes, chat history, original uploads and structured citation details remain private to the owner. [Export matrix](../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type) · [Guest publishing](../.scratch/phase-13-exports-publishing-and-comments/spec.md#publishing)

### Administration, support and launch operations

- **Runtime admin controls.** Edit and validate versioned settings without redeploying. This includes branding, enabled capabilities, plans and entitlements, imports, exporters, themes, layouts, AI prompts and providers, sharing roles, and file, source, text, slide-count, concurrency and spend limits. Customer navigation exposes launched capabilities. [Configuration reference](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#configuration-reference)
- **Privacy and abuse controls.** Scope account data to its owner and guest grants to one deck. Validate uploaded files and enforce configured limits. Moderate prompts and outputs and provide reporting on shared decks. Keep referenced originals private and delete temporary processing copies after 24 hours. Privileged access requires stronger authentication. Support gets limited, audited access to job status and billing corrections. [Security spec](../.scratch/phase-6-accounts-and-access/spec.md#security-rules) · [Authentication](../.scratch/phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [Source retention](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#source-retention)
- **Customer support.** Staff a support email and publish a short help center for billing, credits, exports and sharing. Publish the purchase refund policy and handle refund, account data export and deletion requests through support. Send transactional emails and monitor application errors. [Launch support](#launch-support-and-metrics) · [Email and monitoring](../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry)
- **Launch verification and metrics.** Rehearse signup, test payment, A2UI intake, live generation, responsive editing, all exports and guest viewing and commenting in staging. Rehearse app rollback and backup restoration. Track checkout completion, time to first export or share, generation failure rate and generation cost per completed deck including failed attempts. Keep routine CI and liveness probes off hosted Neon compute and use isolated staging for Neon-specific checks. [Verification](testing.md#public-launch-rehearsal) · [Launch metrics](#launch-support-and-metrics) · [Neon budget](../.scratch/phase-3-database-and-storage/decisions.md#neon-free-compute-budget)

### V1 details still open

- **Sources and output fidelity.** Prove the source handlers, editable PPTX import, PPTX and offline HTML exports, and the initial deck languages across editing and export. Native chart and SmartArt import, animation retention and `.potx` need separate validation before they can be offered. Choose the web-search and generated-image providers, remaining input limits and retention after the last deck stops referencing an original file. The proposed screenshot comparison still needs a decision. [Import and export spec](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#import-and-export) · [Testing](testing.md) · [Decision log](archive/research/early-grilling.md#26-competitive-feature-matrix-and-gap-analysis-follow-up)
- **Billing and production readiness.** Set plan prices and limits, credit prices per action and purchased-credit lifetime. Decide how to settle failed jobs with unknown provider costs and cancelled jobs with missing usage. Verify streaming progress, job recovery, credit settlement, device performance and the full staging workflow. [Billing](../.scratch/phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [Launch verification](testing.md)

### Outside V1

Docs, Sheets, Markdown and a standalone PDF product are deferred. Sites, Design artboards, real-time multi-user editing, team seats, shared ownership, organization billing, Google Slides export, native mobile apps, public API and MCP access, add-ins and embeds are outside the V1 release. [Product scope](#exclusions) · [Artifact decision](../.scratch/phase-2-shared-packages/decisions.md#d-002--four-artifact-types) · [Frontend decision](../.scratch/phase-2-shared-packages/decisions.md#d-020--frontend-frameworks)

Direct MP3 and MP4 ingestion, meeting recording, Google Drive, Gamma and Tome integrations and live spreadsheet syncing are deferred. V1 also excludes multi-deck batch generation, a separate brand compliance report, a dedicated Sources panel, a dedicated whole-deck translation command, a model picker, per-slide drop-off and individual viewer tracking, slide transitions, embedded audio or video playback, narrated MP4 export and an unauthenticated sample-deck demo. [Decision log](archive/research/early-grilling.md#27-spec-index-grilling)
