# Product

Slides is a general-purpose commercial web application for creating and editing presentations with AI across use cases. The deck opens in its chat's artifact panel and has a separate URL for the guest viewer. [Artifact routes](page-map.md#artifact-routes)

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
- The AI uses A2UI controls in chat to ask relevant follow-up questions. Clarification, source research and outline drafting before **Generate** are included under the paid plan's usage limits. Show the editable final outline and credit estimate. Writing slides starts when the customer selects **Generate**. [Billing and metering](../01-decisions/D-025-billing.md#consequences)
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
- After paid access expires, the owner can view or delete existing decks and revoke guest access. Owner downloads, exports, editing and AI require active paid access. [Sharing controls](sharing-comments.md#link-controls)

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
- Track checkout completion rate, elapsed time from the first generation request to the first deck export or share, generation failure rate and generation cost per completed deck during the first month. Count failed attempts in generation cost.

Decisions: [D-002](../01-decisions/D-002-artifact-types.md), [D-003](../01-decisions/D-003-pdf-is-export.md), [D-004](../01-decisions/D-004-no-design-type.md), [D-005](../01-decisions/D-005-standalone-app-and-panel.md), [D-006](../01-decisions/D-006-sharing-and-comments.md), [D-009](../01-decisions/D-009-config-driven-runtime.md), [D-010](../01-decisions/D-010-browser-first.md).
