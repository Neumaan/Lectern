# Notebench Slides specification

A user gives Notebench a prompt and optional source files. Notebench designs a presentation, shows a preview, accepts AI revisions, and downloads the approved deck. The commercial SaaS is the first delivery. The authoring format and exporters should also work in a future local edition with local assets, storage, and inference.

**Decisions**

- Users choose **Creative** or **Template**. Creative is the default. The AI can design a deck from the brief, including its palette, typography, layout, and image direction. Template starts from a selected design with a defined set of layout and brand rules.
- Notebench ships its own slide skills, font catalog, layout examples, and templates. The AI reads the skill for its current task and receives the design context for the selected mode.
- Every deck has a required shared `theme.css`. In Creative mode, the AI writes it after choosing the visual direction. In Template mode, the app saves the selected template's stylesheet with permitted overrides. The app supplies the base canvas styles in both modes.
- The saved deck is HTML, CSS, and structured metadata. Export uses the exact revision shown in the preview.
- Launch with **three download formats: PowerPoint, PDF, and standalone HTML**. PowerPoint uses editable elements where the approved design transfers well, with image layers for effects and a whole-slide image fallback.
- The primary PowerPoint exporter runs app-owned code in the user's browser. The preview and PPTX download use the same validated slide source. A model code execution sandbox is unnecessary for this pipeline.

## 1. The skills the AI reads

A skill is a versioned authoring guide the application provides to the model. It describes what to produce, the permitted HTML and CSS, and examples of good slides. The backend selects the skill for the current task and includes its contents in the model request or exposes them through a read-only lookup tool. The model receives the actual instructions. Mentioning a filename in a prompt is insufficient.

The mode is chosen before the planning request. The user can start in Creative with a brief such as “use ink-blue text, a modern serif, and documentary photos.” In Template, they can choose a named layout family with preview slides. Both modes support the same revisions and exports.

| Skill | When the app loads it | What the model gets |
| --- | --- | --- |
| [Deck planning](#2-from-user-prompt-to-deck-plan) | Before the first model call | How to turn a brief into a narrative, assign each slide a job, develop a creative direction or use the selected template, and ground claims in the supplied sources. |
| [Slide authoring](#4-from-plan-to-slide-html) | Before authoring or regenerating a slide | The HTML and CSS contract, layout examples, asset and citation syntax, and rules for visual hierarchy and readable type. |
| [Review and revision](#6-preview-review-and-ai-revisions) | When a render check fails or a user asks for a change | How to repair crowding, restyle one slide, and return a patch for the correct revision. |

Creative requests receive visual examples and the font lookup contract. Template requests receive the selected template's model-facing guide, layout options, and locked properties. Keep implementation references such as this specification, XML validators, and export scripts on the engineering side. They run only when the app calls them. The supplied HTML-to-PPTX skill inspired the split between planning, shared styles, and per-slide authoring. Write Notebench's own instructions and examples for this project.

For the first release, each slide-writing request reads the authoring skill, that slide's brief, the relevant source excerpts, the validated deck-wide design, and the IDs of assets it may use. Write and render the cover first. Then write the first numbered content slide as a body-slide check. After that check, the remaining content slides can be authored in parallel. The exporter receives the saved deck and runs without another AI call.

## 2. From user prompt to deck plan

Suppose the user writes:

> Make a six-slide proposal for a four-week school-street trial. Use my uploaded notes. Show the street changes, the trial plan, and what the council needs to approve. Give it an editorial look.

1. Resolve user inputs such as audience, goal, slide count, mode, and visual preferences. Count the cover in the requested total unless the user asks for content slides plus a cover. In this example, six slides means a cover and five numbered content slides. Extract relevant material from uploads and give each source excerpt a reference ID. Use product defaults for unspecified choices and record them in the plan.
2. Load the planning skill. Ask the model for the title, audience, story, visual direction, and slide list. Each proposed slide includes its purpose, draft headline, content points, evidence IDs, layout intent, and asset needs. Creative can propose custom compositions. Template maps each slide to a layout in the selected family and can suggest splitting content that will not fit.
3. Validate the plan. Check the slide count, source references, template layout IDs where applicable, and whether the deck answers the brief. If an asset is missing, use an uploaded image, choose from approved licensed assets, or request new artwork through a configured image provider. Unavailable artwork can trigger a slide redesign.
4. Generate and validate the deck-wide theme, then write the cover as the first slide-writing job. Render the cover first. Write the numbered content slides using the same theme.

A plan entry could say that slide 3 should explain three street changes with a wide photo strip and three aligned columns. It should identify which uploaded note supports each change and which image the slide can use.

## 3. The design system and the order of CSS generation

A deck's design system covers its palette, type hierarchy, spacing, image treatment, and composition. Notebench can generate a design system for one deck or reuse the one supplied by a template.

### Creative

The AI designs the deck from the brief. It proposes a palette with concrete color values for backgrounds, body text, accents, and other recurring elements. It picks a display and body font from a searchable catalog of fonts we can legally render and distribute. The catalog exposes styles, weights, script coverage, and export availability. The model can look up candidates during planning. The app fetches or loads the selected font files before rendering.

The AI also specifies image direction, the type scale, and a range of compositions it intends to use. It can invent a new crop, grid, or arrangement for each slide. For example, a street design proposal could use a warm ivory background, dark green text, terracotta accents, an expressive serif for headings, and a restrained sans serif for dense text. The cover might use an off-center diagonal image, while the same deck uses a narrow panoramic crop on its methodology slide.

Give the model examples as design references. Ask it to develop a visual direction appropriate to the audience and subject. Validate the palette for readable combinations and the selected fonts for coverage, then render a cover and a representative body slide to check whether the design works. A failed check can revise the theme before the remaining slides render. Show the user the result as soon as it is ready and let them ask for changes such as “try a bolder heading font.”

### Template

The user chooses a template with preview slides. It supplies a versioned stylesheet, theme tokens, and a family of layouts for different content. The AI plans the story and chooses which layouts suit it. Preserve the template's locked settings, such as brand colors, logo placement, or font pairings. Let the AI adapt the density, imagery, and arrangement within the settings that template exposes. If a content-heavy slide cannot fit a layout, use another layout in the family or split the material across slides.

Start with a small set of original templates. The Quiet City editorial look can be one template and can also provide a reference slide for Creative mode.

### CSS ownership

| Layer | When it exists | Who controls it |
| --- | --- | --- |
| Base CSS | Before any user request | The app defines the fixed canvas, resets, and reusable layout primitives for splits, columns, and positioned layers. |
| Template CSS | Before any user request | We build and version it for Template mode. It defines the reusable layouts, type scale, spacing, and treatments for images, tables, and callouts. |
| Shared `theme.css` (required) | After planning and before the cover | In Creative mode, the AI writes the deck stylesheet for typography, colors, spacing, and reusable layout rules. In Template mode, the app saves the selected template stylesheet with permitted overrides. The app validates it and applies it to every slide. |
| Slide-specific CSS (optional) | With the cover or content slide HTML | The model adds a file when that slide needs its own crop, placement, or styling. The app scopes those rules to that slide and applies template restrictions in Template mode. |

**The shared CSS must be ready before the AI writes the cover.** In Creative mode, the AI writes `theme.css` on top of the app's base canvas styles. The app validates the stylesheet and makes it available to every slide-writing job. If a user says “switch to a blue palette,” update the deck theme and rerender the affected slides. In Template mode, offer the template's permitted palette choices or let the user switch to Creative for broader changes.

For a photo split, the model can use a reusable layout with a 40/60 column balance and a callout positioned over the photo. Another slide can use the same colors and fonts with an edge-to-edge image and a short headline. Consistency comes from the design system. Variety comes from the slide composition.

## 4. From plan to slide HTML

The slide-authoring call receives one slide brief, its source evidence, the selected theme, and available asset IDs. It returns one HTML section and, where needed, slide-specific CSS, notes, and structured data for charts. The system assembles the deck using the ordered slide IDs in `plan.json`.

```html
<section class="slide split" data-slide-id="slide-03">
  <div class="copy">
    <h2 data-element-id="title">Three changes at the corner</h2>
    <p>Shorter crossings, planted edges, and space to sit.</p>
  </div>
  <figure class="visual">
    <img src="asset:courtyard" alt="Concept illustration of a planted street edge">
    <figcaption class="callout">Four-week trial</figcaption>
  </figure>
</section>
```

```css
[data-slide-id="slide-03"] .visual {
  position: relative;
}

[data-slide-id="slide-03"] .callout {
  position: absolute;
  right: var(--space-4);
  bottom: var(--space-4);
}
```

The shared split class handles the grid. The slide CSS positions the callout. The app resolves the image from the deck's assets. Real HTML text and table cells give the exporter meaningful objects to work with. Put chart values, series labels, and chart type in a chart record associated with the HTML element ID. The app can render the chart for preview and reuse its data to create a native PowerPoint chart.

Use a fixed 1280 × 720 canvas for both preview and export. Scale the preview as a unit in the browser window. The allowed markup includes text, lists, tables, figures, and app-defined chart slots. Support layout and visual CSS such as grid, flex, typography, image crops, masking where supported by the renderer, and absolute positioning inside a slide. The app validates markup, CSS, chart data, and asset references. It serves registered assets and disables model-supplied scripts and external requests in the rendering environment.

### HTML contract for the authoring skill

- **One fragment per slide.** Return one root `<section class="slide" data-slide-id="…">` with one visible primary heading. The app supplies the document wrapper and shared CSS. Return optional scoped CSS, speaker notes, citations, and chart data as separate fields.
- **Keep elements identifiable.** Give meaningful text, figures, charts, and callouts a `data-element-id` unique within the slide when they need targeted edits or export mapping. Put body text in paragraphs, lists in list elements, and tabular data in an HTML table. Use real text for titles and labels so the exporter can preserve it where the layout transfers.
- **Use the deck theme before adding local CSS.** Reference the shared type, spacing, and color tokens. Use grid or flexbox for content that should reflow together. Scope any position, crop, or typography overrides to this slide. Allow image bleed and decorative overlaps while keeping text inside the canvas.
- **Resolve images and data explicitly.** Reference registered project images through `asset:<id>` and give each informative image concise alt text. Use an empty alt attribute for decorative images. Reference chart data through the chart element's ID. Keep citations attached to the relevant element in the slide metadata.
- **Give the cover a clear reading order.** Include the deck title, a subtitle if it adds context, and one dominant image or composition. Keep the title legible against the image or background. Use the same visual direction on a representative body slide to check that it works beyond the cover.
- **Return static markup.** Use HTML and CSS for composition. The app supplies chart rendering and any presentation controls. It validates the chosen tags, styles, URLs, and asset references before building the preview document.

## 5. Files the AI writes for one PowerPoint deck

This is the source folder for one presentation. The AI returns content in structured responses and Notebench saves it under these paths. In Template mode, Notebench supplies the shared stylesheet from the selected template.

```text
quiet-city/
  plan.json                # Deck title, audience, ordered slide IDs, and slide briefs
  theme.tokens.json        # Palette, chosen font IDs, sizes, and spacing
  theme.css                # Required shared CSS for the cover and every content slide
  slides/
    cover.html             # Title page, authored and displayed first
    cover.css              # Optional styling for the cover
    cover.json             # Optional speaker notes and citations for the cover
    slide-01.html          # First content slide, after the cover
    slide-01.css           # Optional styling for the first content slide
    slide-01.json          # Optional speaker notes and citations
    slide-02.html          # Second content slide
    slide-02.json          # Optional notes, citations, and chart IDs
  charts/
    slide-02.json          # Optional chart data for slide 2
```

Reserve `cover` as the ID of the title page. Number content slides starting at `slide-01`. The first entries in `plan.json` are `["cover", "slide-01", "slide-02"]`, in that order. Those three entries produce three PowerPoint pages. Use each content slide's assigned number for its HTML, optional CSS, notes, and chart data. If the user reorders the content slides, update the order in `plan.json` and keep each slide's files together.

The AI writes the plan and chooses the theme first. Notebench validates the required `theme.css`, then the AI writes the cover followed by the content slides. The app resolves referenced asset IDs and builds `deck.pptx` on export.

## 6. Preview, review, and AI revisions

Render each slide in the user's browser using the approved theme, fonts, assets, and fixed canvas. Wait for fonts and images before measuring. Check for clipping, missing assets, text collisions, and unexpected slide dimensions. Use a contact sheet to review whether the deck has a consistent visual direction and varied body-slide compositions. A vision-capable model can suggest repairs when it is available.

### Runnable HTML checker

Run scripts/check-slides.cjs (`scripts/check-slides.cjs`, absent from checkout) on the assembled, self-contained deck HTML. The product can use the same checks after assembling a draft, after an AI revision, and before handing an approved revision to the exporter.

```powershell
npm install --no-save --no-package-lock playwright
node scripts/check-slides.cjs fixtures/quiet-city.html --channel chrome
node scripts/check-slides.cjs fixtures/slide-layout-invalid.html --channel chrome
```

The Chrome option uses an installed Google Chrome. With Playwright Chromium installed via `npx playwright install chromium`, omit `--channel chrome`.

The Quiet City preview should pass with six slides. The invalid slide fixture (`fixtures/slide-layout-invalid.html`, absent from checkout) intentionally fails with exit code `1` for a broken image, clipped text, and overlapping text.

The checker reports its slide count and errors as JSON. It checks for a visible heading on each slide, 1280 × 720 dimensions, duplicate explicit slide IDs, missing or broken images, clipped text, and unintended text collisions. It flags common active content and blocked asset requests and disables page JavaScript during the check. Exit code `0` means pass, `1` means the HTML failed a check, and `2` means the checker could not run. A deliberate text overlap can use `data-allow-overlap` to suppress collision reports for that element. Bounds and image checks still apply.

Use error reports to give the AI a specific repair request such as “Slide 3. The title overlaps the first caption. Shorten the title or move the caption.” Rerender and check the revised slide before saving it as the preview revision. Production also needs an HTML and CSS allowlist before rendering, plus a visual review for contrast, hierarchy, balance, and fidelity after PowerPoint export. Those checks are separate from this Chromium layout prototype.

The user's revision request is scoped by the selected slide or explicit request. For “move the callout to the bottom left of slide 3,” send the current slide HTML, its current revision, the approved theme, and the revision skill. The AI returns the updated HTML or scoped CSS. Validate, rerender, then save it as a new revision. If someone has already edited the slide, reject the stale patch and rerun it against the current version when appropriate. Keep undo or revision history available.

## 7. Three launch exports

| User chooses | What the app uses | What the user gets |
| --- | --- | --- |
| **PowerPoint (.pptx)** | Browser layout and browser-side PptxGenJS | Widescreen deck, editable text where layout transfers, native tables and charts where supported, visual layers as images, and speaker notes. |
| **PDF (.pdf)** | DocConv converts the approved HTML and print CSS to PDF in the hosted app | One slide per page. Check that text remains selectable and links work. |
| **Standalone HTML (.html)** | App-owned HTML packaging | One offline presentation file with embedded styles and assets, and app-owned navigation if needed. |

Offer these three choices in the Export menu. Keep PNG previews inside the app. Export a PNG ZIP later if there is demand. Ship one PowerPoint option at launch. Apply the same fidelity rules for every deck instead of asking the user to choose between different PPTX engines.

### PowerPoint export in detail

1. Pin the export to the approved deck revision. Assemble its validated HTML, CSS, fonts, and assets in a fixed-size export surface in the user's browser.
2. Read text, images, shapes, and layer order from the rendered DOM. Translate positions from 1280 ? 720 to 16:9 PowerPoint coordinates. Keep text in meaningful editable boxes if wrapping and placement hold.
3. Rasterize supported complex crops, gradients, and decoration with an application-owned browser renderer. Hide editable text in the captured layer to avoid duplication. Preserve layer order. Test the rasterizer against the Quiet City diagonal crop. The prototype used headless screenshots, so a normal browser tab still needs its own capture test.
4. Use PptxGenJS in the browser to assemble the slide. Use native text, shapes, tables, and charts where they preserve the approved design. Generate native charts from the saved chart data and add speaker notes from the slide metadata.
5. Use a whole-slide image as a fidelity fallback when the browser can capture the slide and a smaller image layer cannot fix the difference. If the client cannot capture an effect it needs, report the issue. A separate conversion service can offer an image-based fallback once validated.
6. Download the generated PPTX from the browser. Process slide artwork in sequence and release temporary captures after use. Test a full deck on slower devices. Open the result in PowerPoint and check slide count, fidelity, and native editability.

The Gamma-inspired grid prototype (`fixtures/quiet-city-03-gamma-grid.pptx`, absent from checkout) came closest to the Quiet City HTML (`fixtures/quiet-city.html`, absent from checkout) cover crop and used editable text per line. It is our local reference for the visual-layer strategy. The direct PptxGenJS prototype (`fixtures/quiet-city-02-claude-direct.pptx`, absent from checkout) preserved native diagram objects. The supplied converter prototype (`fixtures/quiet-city-01-supplied-skill.pptx`, absent from checkout) shows where a general DOM conversion substituted fonts and simplified a crop. Use these as fixtures for what the production exporter should improve. For PowerPoint, DocConv stays optional. Its advertised HTML-to-PPTX route outputs one full-slide image per slide, and the project has not tested that route end to end.

Keep those three PowerPoint files as visual comparisons. They have three pages each and contain no native tables or charts. Add a separate exporter fixture as the production pipeline is built. Its input should use the documented source layout with a required `theme.css`, `cover.html` first, numbered content slides, and per-slide CSS only where needed. Include one native table, one chart with known values, and a layered image effect. Use it to test source assembly, cover order, and native editability in the downloaded file.

## 8. Where export runs

The user's browser renders the preview and generates PowerPoint. The SaaS API stores the revision, manages access to assets, and serves the validated deck source. For hosted PDF export, the API sends the approved HTML, print styles, and resolved assets to DocConv's HTML-to-PDF route. Conversion uses its authenticated `POST /v1/convert` endpoint. This keeps headless Chromium off the 512 MB API instance. Package standalone HTML directly from the saved deck. The [advertised formats](https://docconv-pl98.onrender.com/v1/formats) were verified. Run an authenticated export of Quiet City before relying on DocConv for PDF.

Claude's Slides viewer source showed browser-side PPTX generation. The investigation read that path in source and had no runtime access to the viewer export. In the separate standalone Claude test, the model wrote a PptxGenJS script and ran it in its sandbox. Notebench ships a browser exporter that consumes the validated HTML, CSS, and chart data.

## 9. Implementation order and acceptance

1. **Build the rendering contract.** Take the existing Quiet City slides, store them using the project structure, compile the editorial theme, and render at 1280 × 720. Prove that the cover crop and callout survive in the preview.
2. **Prove the browser PPTX exporter, then complete the other downloads.** Export the Quiet City cover from a normal browser tab. Confirm the diagonal crop matches the preview and the title can be edited in PowerPoint. Add a native table, a chart with known values, and complex visual layers. Check that PowerPoint opens the file without repair, PDF has one page per slide and readable text, and standalone HTML opens offline.
3. **Connect planning and authoring in both modes.** Give the model the three skills. Run two different briefs in Creative mode and check that the AI chooses palettes, typography, and compositions suited to each brief. Generate a deck in Template mode and check that it respects the locked design choices and uses layout variants suited to its content. Verify the evidence, charts, and images in every deck.
4. **Connect editing and revision-aware jobs.** Revise a slide and then change the deck palette. Reopen the project, confirm the new preview, and export the same revision in all three formats. Check that a full-slide fallback is visible in the export result.
5. **Set the release quality bar.** Compare all slides in the deck with the approved preview, especially dense content slides. Test font substitution, long headlines, multilingual copy, and chart edits. The user should be able to present the downloaded file after a quick AI revision.

The first release is complete when a user can go from a prompt and optional uploads to an approved deck, revise an individual slide, and download PowerPoint, PDF, or HTML from the saved revision.
