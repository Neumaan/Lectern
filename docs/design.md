# Lectern Design Tokens & UI System (`design.md`)

> **How to use this file:** This is the approved design-token spec for Lectern's default app theme, **Authorship**. Use one shared stylesheet in `@acme/ui` for both Light and Dark modes. Shared configuration (`packages/config/lib/ui.ts`) supplies these semantic color values so palette changes can be made centrally without rewriting UI code (see `finalstack.md` Section 4).
>
> **Scope rule:** These tokens style the **app chrome** only. Deck content (slides, thumbnails, guest-viewer slides, PPTX / PDF / PNG / HTML exports) is styled by deck themes and brand kits (`--slide-*`, `--slide-chart-1..N`) and stays independent of app light/dark mode.

---

## 1. Identity & Scope

| Field | Value |
|---|---|
| Project / Product | `Lectern` |
| Theme / Brand Variant | `Authorship` (default Lectern app theme) |
| Owner | `Lectern product & design` (name a single accountable owner before launch) |
| Supported Color Modes | Light and Dark |
| Default Mode | `system` |
| Primary App Language(s) | `en` (phase-one interface is English) |
| Supported Content / Export Scripts | `Latin` (en, es, fr, de) and `Devanagari` (hi). Arabic-script and Hebrew decks join after the RTL editing and export checks pass. |
| RTL Support Status | `planned` (Section 8 rules are applied from day one so enabling RTL needs no rewrite) |
| Icon Library | `lucide-react` |
| Component Primitives | `shadcn/ui + Base UI`, and `UI SDK` for selected controls |
| Token Format / Engine | `css-custom-properties + tailwind-v4-@theme` |
| Runtime-Editable Source | `packages/config/lib/ui.ts`, backed by the runtime store and admin interface (D-009) |


### 1.1 Palette Rationale (Authorship)

Lectern's color records who made what. The interface is ink on near-white. Two colors are reserved: amber for what the AI wrote or revised, and blue for what a guest commented. The owner is simply ink.

| Name | Role | Light | Dark |
|---|---|---|---|
| Paper | `--background` | `#FAF9F6` | `#161614` |
| Ink | `--foreground`, `--primary` (every action), selection, focus | `#1A1A1A` | `#F2F1ED` |
| Amber | `--author-ai` (AI-written or AI-revised content) | `#F2A900` | `#F2B21A` |
| Blue | `--author-guest` (guest comments and pins) | `#2F66DE` | `#6C9BFF` |

Rules:

- Buttons, links, selection and focus are ink. There are no accent fills on actions, except AI buttons inside AI panels (`--author-ai`).
- Amber appears only on AI-written or AI-revised content, the AI tag and AI panels. It is never a general button color and never the warning color. `--warning` is a separate orange-brown that always ships with an icon.
- Blue appears only on guest comments and pins. `--info` is neutral gray so an info banner never reads as a guest.
- Authorship never relies on color alone. AI marks carry an `AI` tag and guest marks carry a numbered pin and the guest's name.
- App dashboard chart hues (`--chart-1..6`, Section 2.5) are a separate, non-authorship set and never reuse AI amber or guest blue.
- Illustrations are ink linework on near-white, with amber allowed as a single spot color.

---

## 2. Color Token Schema (Semantic Roles Only)

Use one shared stylesheet in `@acme/ui` for both modes. Shared configuration supplies its semantic color values so palette changes can be made centrally.

Fill in **both** Light and Dark values for every token you use. Always specify the **paired foreground/background** so contrast can be verified directly against Section 5.

### 2.1 Surfaces & Text

| Token | What It Is (Role) | Light Value | Dark Value | Paired With (For Contrast Check) |
|---|---|---|---|---|
| `--background` | Main page / app canvas background | `#FAF9F6` | `#161614` | `--foreground` |
| `--foreground` | Default primary body text on `--background` | `#1A1A1A` | `#F2F1ED` | `--background` |
| `--surface` | Base container/panel background (sidebars, headers, shells) | `#F5F4F0` | `#1D1D1B` | `--surface-foreground` |
| `--surface-foreground` | Default text/icons on `--surface` | `#1A1A1A` | `#F2F1ED` | `--surface` |
| `--surface-elevated` | Raised container (cards, floating panels, toolbars) | `#FFFFFF` | `#262624` | `--surface-elevated-foreground` |
| `--surface-elevated-foreground` | Text/icons on `--surface-elevated` | `#1A1A1A` | `#F2F1ED` | `--surface-elevated` |
| `--surface-sunken` | Recessed background (workspace backdrop, wells, tracks) | `#F1F0EC` | `#0F0F0E` | `--muted-foreground` |
| `--popover` | Overlays (menus, dropdowns, tooltips, dialogs, drawers) | `#FFFFFF` | `#2C2C29` | `--popover-foreground` |
| `--popover-foreground` | Text/icons inside `--popover` | `#1A1A1A` | `#F2F1ED` | `--popover` |
| `--overlay-scrim` | Backdrop dimmer behind modal/drawer overlays | `rgb(26 26 26 / 0.50)` | `rgb(0 0 0 / 0.65)` | *(non-text backdrop)* |

### 2.2 Brand, Interactive & Emphasis

| Token | What It Is (Role) | Light Value | Dark Value | Paired With |
|---|---|---|---|---|
| `--primary` | Main action fill (primary button, active state, key CTA) | `#1A1A1A` | `#F2F1ED` | `--primary-foreground` |
| `--primary-hover` | Hover state for `--primary` | `#333333` | `#FFFFFF` | `--primary-foreground` |
| `--primary-foreground` | Text/icons on `--primary` | `#FFFFFF` | `#161614` | `--primary` |
| `--secondary` | Secondary button / subtle action fill | `#EFEEEA` | `#2A2A27` | `--secondary-foreground` |
| `--secondary-hover` | Hover state for `--secondary` | `#E6E4DE` | `#353532` | `--secondary-foreground` |
| `--secondary-foreground` | Text/icons on `--secondary` | `#1A1A1A` | `#F2F1ED` | `--secondary` |
| `--muted` | Subtle background (inactive tabs, skeleton base, chips) | `#F1F0EC` | `#222220` | `--muted-foreground` |
| `--muted-foreground` | Secondary/helper/caption text, placeholders, metadata | `#5A5A55` | `#A8A8A0` | `--background`, `--surface`, `--muted` |
| `--accent` | Interactive hover/highlight background (menu item, row hover) | `#EFEEEA` | `#30302D` | `--accent-foreground` |
| `--accent-foreground` | Text/icons on `--accent` | `#1A1A1A` | `#F2F1ED` | `--accent` |
| `--selection` | Active selection indicator (outline, text highlight, active tab) | `#1A1A1A` | `#F2F1ED` | `--selection-foreground` |
| `--selection-soft` | Translucent tint for selected region/row/marquee fill | `rgb(26 26 26 / 0.08)` | `rgb(242 241 237 / 0.14)` | `--foreground` |
| `--selection-foreground` | Text/icons on solid `--selection` | `#FFFFFF` | `#161614` | `--selection` |
| `--link` | Inline clickable hyperlink text | `#1A1A1A` | `#F2F1ED` | `--background`, `--surface` |
| `--link-hover` | Hover state for inline hyperlinks | `#3D3D3D` | `#FFFFFF` | `--background`, `--surface` |

### 2.3 Borders, Inputs & Focus

| Token | What It Is (Role) | Light Value | Dark Value | Notes |
|---|---|---|---|---|
| `--border` | Default divider / card / panel border | `#E4E2DC` | `#34342F` | Subtle structural separation |
| `--border-strong` | Emphasized border (hover, active container, table frame) | `#BDBBB4` | `#55554E` | Must remain distinguishable |
| `--input` | Form control border (input, select, textarea, checkbox) | `#8A8A84` | `#7D7D75` | Check non-text contrast target |
| `--input-bg` | Form control fill background | `#FFFFFF` | `#1D1D1B` | Pair with `--foreground` |
| `--ring` | Keyboard `:focus-visible` indicator outline | `#1A1A1A` | `#F2F1ED` | Must be clearly visible in both modes |
| `--disabled-bg` | Disabled control background | `#EFEEEA` | `#222220` | Communicate state via cursor/aria too |
| `--disabled-foreground` | Disabled text/icon color | `#8E8E88` | `#6E6E68` | Exempt from normal text contrast, keep legible |

### 2.4 Semantic Status Colors

> Always pair status color with an icon, label, or shape — never communicate meaning by color alone.

> Naming: `--<status>` is the solid fill, `--<status>-foreground` its text/icon, and `--<status>-soft-bg`, `--<status>-soft-border`, `--<status>-soft-fg` the soft badge/banner set. Table cells below read in that order.

| Token Group | Role | Solid BG (`Light` / `Dark`) | Solid FG (`Light` / `Dark`) | Soft BG (`Light` / `Dark`) | Soft Border (`Light` / `Dark`) | Soft FG (`Light` / `Dark`) |
|---|---|---|---|---|---|---|
| `--destructive` | Errors, delete actions, failures, invalid fields | `#C62828` / `#FF8A80` | `#FFFFFF` / `#2B0805` | `#FDEBE7` / `#3A1F1C` | `#F0B3A6` / `#7C3128` | `#8C1D16` / `#FFB9AF` |
| `--success` | Saved, completed, verified, positive trend | `#2E7D4F` / `#5CC48A` | `#FFFFFF` / `#04200F` | `#E4F2E8` / `#12301F` | `#A4D1B3` / `#2F6A4A` | `#1B5A36` / `#A5E5C0` |
| `--warning` | Caution, limits approaching, conflicts, unsaved | `#A34700` / `#FF9A4D` | `#FFFFFF` / `#2B1200` | `#FDEBDD` / `#3A1F0C` | `#EFB88A` / `#7A4012` | `#7A3500` / `#FFC9A0` |
| `--info` | Neutral tips, AI status, progress, informational notice | `#4A4A45` / `#C9C9C2` | `#FFFFFF` / `#161614` | `#EFEEEA` / `#262624` | `#CFCDC6` / `#4A4A44` | `#2E2E2B` / `#E0E0DA` |

### 2.5 Cell, Table, Editor & Data-Visualization Tokens

Use these slots so different **cell types** (tables, grids, kanban cards, spreadsheet cells, slide elements, app chart series, AI blocks) stay themeable independently.

> **Scope note:** `--chart-1..6` style **app chrome charts only** (usage, credits, billing, admin analytics). Slide and PPTX/PDF/PNG/HTML export charts use deck-theme tokens (`--slide-chart-1..N`, Section 2.6). `--chart-2` uses Slate (`#475569` / `#94A3B8`) and `--chart-3` uses Warm Taupe (`#73665C` / `#B8A99A`), keeping app charts calm and separate from AI amber, guest blue, and the editor snap guide.

| Token | What It Is (Role) | Light Value | Dark Value | Paired With |
|---|---|---|---|---|
| `--cell-bg` | Default data/table cell background | `#FFFFFF` | `#1D1D1B` | `--cell-foreground` |
| `--cell-foreground` | Default text inside a cell | `#1A1A1A` | `#F2F1ED` | `--cell-bg` |
| `--cell-alt-bg` | Alternating/striped row or secondary cell background | `#FAF9F6` | `#212120` | `--cell-foreground` |
| `--cell-header-bg` | Table/grid header cell background | `#F1F0EC` | `#2C2C29` | `--cell-header-foreground` |
| `--cell-header-foreground` | Header cell label text/sort icon | `#1A1A1A` | `#F2F1ED` | `--cell-header-bg` |
| `--cell-hover-bg` | Hovered row or cell background | `#F5F4F0` | `#262624` | `--cell-foreground` |
| `--cell-selected-bg` | Selected cell/row background | `#E6E4DE` | `#3A3A36` | `--cell-foreground` |
| `--cell-active-border` | Active/focused editable cell outline | `#1A1A1A` | `#F2F1ED` | `--cell-bg` |
| `--cell-editing-bg` | Background while a cell is actively being edited | `#FFFFFF` | `#1D1D1B` | `--cell-foreground` |
| `--cell-readonly-bg` | Locked/computed/read-only cell background | `#F5F4F0` | `#191918` | `--muted-foreground` |
| `--cell-error-bg` | Validation-failed cell background | `#FDEBE7` | `#3A1F1C` | `--destructive-soft-fg` |
| `--cell-border` | Internal gridline between cells | `#EBE9E3` | `#2C2C29` | `--cell-bg` |
| `--ai-surface` | AI message / assistant / Ask-AI surface fill | `#FFF6D9` | `#2D250B` | `--ai-foreground` |
| `--ai-border` | AI surface border (decorative; paired with `--ai-surface`) | `#E0B84A` | `#7A6016` | `--ai-surface` |
| `--ai-foreground` | Text/icons on `--ai-surface` | `#3B2E00` | `#FFE9A8` | `--ai-surface` |
| `--guide-line` | Editor snap / alignment guide line | `#D6249F` | `#FF6AD0` | *(canvas backdrop)* |
| `--handle-bg` | Transform/resize/rotate handle fill | `#FFFFFF` | `#161614` | `--handle-border` |
| `--handle-border` | Transform/resize/rotate handle outline | `#1A1A1A` | `#F2F1ED` | `--handle-bg` |
| `--chart-1` .. `--chart-6` | App dashboard categorical data-visualization series colors | `#1A1A1A, #475569, #73665C, #1F7A5A, #C2410C, #6B5B95` | `#F2F1ED, #94A3B8, #B8A99A, #4FC2A0, #FF8A5C, #B7A6E6` | `--surface-elevated` *(plus patterns/labels)* |
| `--chart-grid` | Axis & gridline stroke inside charts | `#E4E2DC` | `#34342F` | `--surface-elevated` |

### 2.5a Authorship Tokens

Color that records who made content. See Section 1.1 for the rules.

| Token | Role | Light Value | Dark Value | Paired With |
|---|---|---|---|---|
| `--author-ai` | Solid fill for the AI tag and AI buttons inside AI panels (never a thin line on white; use `--author-ai-edge`) | `#F2A900` | `#F2B21A` | `--author-ai-foreground` |
| `--author-ai-foreground` | Text on `--author-ai` | `#1A1A1A` | `#161614` | `--author-ai` |
| `--author-ai-edge` | 2px rule beside AI-written text; >= 3:1 against surfaces | `#B87800` | `#F2B21A` | `--surface-elevated` |
| `--author-ai-soft` | Marker background behind AI-written text; text stays `--foreground` | `#FFEBB0` | `#3A2F0A` | `--foreground` |
| `--author-guest` | Guest comment pin and bubble accent | `#2F66DE` | `#6C9BFF` | `--author-guest-foreground` |
| `--author-guest-foreground` | Text on `--author-guest` | `#FFFFFF` | `#0B1A3D` | `--author-guest` |
| `--author-guest-soft` | Guest comment bubble background | `#EEF3FE` | `#16233F` | `--foreground` |
| `--author-guest-border` | Guest comment bubble border | `#BBD0FA` | `#2F4C84` | *(decorative)* |

### 2.5b Interaction States and Loading

| Token | Role | Light Value | Dark Value | Paired With |
|---|---|---|---|---|
| `--primary-pressed` | Pressed state of primary actions | `#0D0D0D` | `#D9D8D3` | `--primary-foreground` |
| `--skeleton` | Loading placeholder for pending slides and panels | `#ECEAE4` | `#2A2A27` | *(decorative)* |
| `--skeleton-highlight` | Sweep highlight on skeletons (static under reduced motion) | `#F6F5F1` | `#363633` | *(decorative)* |

| Control | Default | Hover | Pressed | Focus-visible | Disabled | Loading |
|---|---|---|---|---|---|---|
| Primary button | `--primary` | `--primary-hover` | `--primary-pressed` | `--ring` 2px, 2px offset | `--disabled-bg` / `--disabled-foreground` | Spinner in `--primary-foreground`, label kept, width locked |
| Secondary button | `--secondary` | `--secondary-hover` | `--secondary-hover` + 1px `--border-strong` | `--ring` 2px, 2px offset | `--disabled-bg` / `--disabled-foreground` | Spinner in `--secondary-foreground` |
| Text link | `--link`, underlined | `--link-hover` | `--link-hover` | `--ring` 2px | `--disabled-foreground` | n/a |
| Generate (AI action) | `--primary` | `--primary-hover` | `--primary-pressed` | `--ring` 2px, 2px offset | Disabled until the outline is valid | Stage name replaces the label while writing; `--skeleton` on pending slides |

The focus ring is ink in light mode and off-white in dark mode, so it stays visible on any filled control.

### 2.6 Custom Variant / Brand-Kit Override Slots

Duplicate this block for each custom theme, tenant brand kit, or specialized cell type:

| Variant Name | Overridden Tokens | Scope (`app` / `document` / `slide` / `cell-type`) |
|---|---|---|
| Lectern Default | None (baseline Section 2 values) | `app` |
| Deck theme / brand kit | `--slide-bg`, `--slide-fg`, `--slide-accent`, `--slide-font-display`, `--slide-font-body`, `--slide-chart-1..N`. A brand kit never overrides app tokens; it only restyles deck content and PPTX exports. | `slide` |
| Presenter & guest viewer stage | `--background` → `#0F0F0E`, `--foreground` → `#F2F1ED`; controls on `--popover` with `--shadow-md`. The slide itself keeps the deck theme. | `document` |
| Brand / template lock conflict (A2UI) | `--warning-soft-bg`, `--warning-soft-border`, `--warning-soft-fg` on the side-by-side value comparison shown before Generate | `app` |
| Public marketing site | Light `--background` → `#FFFFFF`, light `--surface-sunken` → `#FFFFFF`; opens in light mode instead of `system`. Dark mode values stay unchanged. | `site` |

---

## 3. Typography & Font Token Schema

Self-host production fonts with `@fontsource` or `@fontsource-variable` so rendering stays consistent across browsers, standalone HTML exports, and document converters. Verify each font family's individual license before adoption.

### 3.1 Font Families

| Token | Role | Primary Family | Script Fallbacks (if needed) | Generic Fallback | Loading Strategy |
|---|---|---|---|---|---|
| `--font-sans` | App UI, controls, body copy | `Albert Sans Variable` (`@fontsource-variable/albert-sans`) | `Noto Sans Devanagari Variable` for Hindi. Planned for RTL: `Noto Sans Arabic Variable`. | `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Self-hosted woff2, `font-display: swap`, `unicode-range` subsets (latin, latin-ext, devanagari). Preload only the latin file. |
| `--font-display` | Marketing hero, large headings, slide titles (same family as `--font-sans`, set at weight 500 with tight tracking) | `Albert Sans Variable` | `Noto Sans Devanagari Variable` at weight 600 for Hindi headings | `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Same file as `--font-sans`; no extra download. |
| `--font-mono` | Code blocks, tokens, numeric IDs, shortcuts | `Geist Mono Variable` (`@fontsource-variable/geist-mono`) | None needed (Latin content only) | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` | Self-hosted woff2, `swap`. Load lazily with the first code or shortcut surface. |
| `--font-serif` *(optional)* | Not used in the app; reserved for editorial deck themes | `none` in phase one | `none` | `ui-serif, Georgia, serif` | `optional`: add only if a starter theme needs it |

### 3.2 Type Scale (Semantic Roles)

| Role Token | Used For | Size (`min` / `fluid` / `max`) | Weight Token | Line Height Token | Letter Spacing Token |
|---|---|---|---|---|---|
| `--text-display` | Hero / cover slide headline | `2.5rem / 1.4rem + 3.4vw / 4.5rem` | `--weight-display` | `--leading-tight` | `--tracking-tight` |
| `--text-h1` | Page / view title | `1.75rem / 1.4rem + 1.2vw / 2.25rem` | `--weight-heading` | `--leading-tight` | `--tracking-tight` |
| `--text-h2` | Section heading | `1.375rem / 1.2rem + 0.6vw / 1.75rem` | `--weight-heading` | `--leading-snug` | `--tracking-tight` |
| `--text-h3` | Card / panel / modal title | `1.0625rem / 1rem + 0.25vw / 1.25rem` | `--weight-heading` | `--leading-snug` | `--tracking-normal` |
| `--text-body` | Default paragraph / UI copy | `1rem (fixed)` | `--weight-regular` | `--leading-normal` | `--tracking-normal` |
| `--text-body-sm` | Compact UI, tables, dense panels, cells | `0.875rem (fixed)` | `--weight-regular` | `--leading-normal` | `--tracking-normal` |
| `--text-label` | Form labels, buttons, tabs, nav items | `0.875rem (fixed)` | `--weight-medium` | `--leading-tight` | `--tracking-normal` |
| `--text-caption` | Helper text, badges, timestamps, footnotes | `0.75rem (fixed)` | `--weight-regular` | `--leading-normal` | `--tracking-normal` |
| `--text-overline` | Uppercase group headers / eyebrows | `0.75rem (fixed)` | `--weight-semibold` | `--leading-tight` | `--tracking-wide` |
| `--text-code` | Inline code, diffs, JSON, HTML/CSS inspector | `0.8125rem (fixed)` | `--weight-regular` | `--leading-relaxed` | `--tracking-normal` |

### 3.3 Weight, Line-Height, Tracking & Numeric Rules

| Category | Token | Value | Notes |
|---|---|---|---|
| Weights | `--weight-regular` / `--weight-medium` / `--weight-semibold` / `--weight-bold` | `400` / `500` / `600` / `700` | Albert Sans, Noto Sans Devanagari and Geist Mono variable files cover all four. Aliases: `--weight-display` = 500, `--weight-heading` = 600. |
| Line Heights | `--leading-tight` / `--leading-snug` / `--leading-normal` / `--leading-relaxed` | `1.15` / `1.3` / `1.5` / `1.7` | Under `:lang(hi)` raise to `1.3` / `1.45` / `1.7` / `1.85` so Devanagari matras and headlines do not clip. |
| Tracking | `--tracking-tight` / `--tracking-normal` / `--tracking-wide` | `-0.02em` / `0` / `0.08em` | Force `0` on `:lang(hi)` and any Arabic-script content. `--tracking-wide` is for Latin overlines only. |
| Numerics | `font-variant-numeric` | `tabular-nums` on tables, chart labels, credit counters, timers and slide numbers | Prevents layout jitter as credit estimates and progress counts update. Confirm the installed Albert Sans build ships `tnum`; otherwise render counters in `--font-mono`. |

---

## 4. Light & Dark Mode Specification

Phase 2 uses configured theme defaults and resolves the system color scheme for the app shells. Runtime palette editing and publication follow the runtime configuration work. Saving an account's explicit preference follows the accounts workflow. [Phase 2 configuration](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#phase-2-and-phase-4-configuration) · [Accounts](roadmap.md#phase-6-accounts-access-and-security-baseline)

Define how the product behaves when switching modes — do not simply invert values.

| Aspect | Light Mode Behavior | Dark Mode Behavior |
|---|---|---|
| Root switch mechanism | `:root` default plus `html[data-theme="light"]` | `html[data-theme="dark"]` |
| System preference fallback | Follow `prefers-color-scheme: light` when user chooses `system` | Follow `prefers-color-scheme: dark` when user chooses `system` |
| Persistence | Account preference (`light` / `dark` / `system`), mirrored to a cookie (the public marketing site uses `localStorage` and opens in light mode; see Section 2.6) | Same owner. A blocking inline script in `<head>` reads the preference and sets `data-theme` before first paint to avoid a flash of the wrong theme. |
| Elevation & depth | Convey hierarchy via warm-tinted `--shadow-*` plus 1px `--border` hairlines | Convey hierarchy via surface-step separation (`--background` → `--surface` → `--surface-elevated` → `--popover`) plus crisp `--border` *(shadows alone disappear on dark surfaces)* |
| Contrast & saturation | Near-white background (`#FAF9F6`), never pure white (public marketing site uses `#FFFFFF`; see Section 2.6). Ink `--primary` holds 17.4:1 with white text. Amber and blue are reserved for authorship and never carry body text. | No pure `#000` or `#FFF` fields. The canvas is a warm near-black and `--primary` becomes off-white with dark text. Amber and blue lighten slightly to keep 3:1 on dark surfaces. |
| Borders & dividers | `--border` for hairlines, `--border-strong` for hover, active and table frames, `--input` (3.3:1) for form controls | Borders step up in lightness (`#34342F` / `#55554E`) so panel, cell and card edges stay clearly visible |
| Images / logos / embeds | Wordmark and mark in ink (`--foreground`). Transparent uploads sit on `--surface-elevated`. | Ship an off-white wordmark. Transparent user logos and images get a 1px `--border` frame on `--surface-elevated`; never auto-invert user assets. |
| Charts & syntax themes | Light `--chart-1..6` set (Section 2.5) with a light code theme on `--surface-sunken` | Dark `--chart-1..6` set (Section 2.5) with a dark code theme on `--surface-sunken` |
| Document / slide / export canvas | Slides, thumbnails, the guest-viewer slide and PPTX / PDF / PNG / HTML exports render from the deck theme only and never read app `--background` or `--foreground`. Only the stage around the slide (`--surface-sunken`) follows app mode. | Same. App dark mode must **not** accidentally recolor user-authored light documents/slides. |
| Native browser controls | Set `color-scheme: light` | Set `color-scheme: dark` *(fixes scrollbars, date pickers, form controls)* |

---

## 5. WCAG Contrast & Accessibility Verification Matrix

Use this table to verify every theme (light, dark, and each custom brand kit) **before shipping**.

### 5.1 Required Targets

| Check | Target Level | Minimum Ratio / Rule | Tool / Method |
|---|---|---|---|
| Normal body text (`< 18pt` / `< 14pt bold`) | `AA` (body and cell text built to AAA) | `4.5:1` (AA). Core pairs `--foreground`, `--surface-foreground`, `--cell-foreground` are built to `7:1`. | Contrast checker + `axe-core` |
| Large text (`>= 18pt` or `>= 14pt bold`) | `AA` | `3:1` | Contrast checker + `axe-core` |
| UI components & graphical objects (input borders, icons conveying info, focus rings, chart bars) | `AA` | `3:1` against adjacent background | Manual audit + contrast checker |
| Text over images / gradients / translucent surfaces | `AA` | Put text on a solid `--popover` or a `--overlay-scrim` backdrop that keeps `4.5:1` | Visual + sampled pixel check |
| Focus indicator (`:focus-visible`) | `AA` | Clearly visible ring with sufficient contrast & offset; never `outline: none` without replacement | Keyboard tab-through |
| Color-blind / non-color cues | Required | Status, errors, active tabs, chart series also use icons, labels, underline, or patterns | Grayscale / CVD simulator |
| Minimum touch target size | `24×24px` | `24×24px` (WCAG 2.2 AA) minimum; `44×44px` on touch devices for buttons, thumbnails and the hit area of editor handles (visual handle can stay 12px). The `xs` and `icon-xs` buttons and the buttons inside input groups may stay smaller, but never below `24×24px` | DevTools / Playwright |
| Browser zoom & reflow | Required | Usable at 200% zoom and narrow viewports with no clipped primary actions | Manual / Playwright responsive |
| Motion preference | Required | Respect `prefers-reduced-motion: reduce` (CSS + `<MotionConfig reducedMotion="user">`) | OS/DevTools emulation |
| Text spacing & localization expansion | Required | No fixed heights that clip wrapped text, tall scripts, or longer translations | Test long strings + non-Latin scripts |

### 5.2 Theme Contrast Sign-Off Log

Copy one row per foreground/background pair and record the **measured ratio** for both modes:

| Pair (`Foreground` on `Background`) | Role (`normal-text` / `large-text` / `ui`) | Light Ratio | Light Pass? | Dark Ratio | Dark Pass? | Notes |
|---|---|---|---|---|---|---|
| `--foreground` on `--background` | `normal-text` | `16.53:1` | `[x]` | `16.03:1` | `[x]` | AAA |
| `--surface-foreground` on `--surface` | `normal-text` | `15.81:1` | `[x]` | `14.94:1` | `[x]` | AAA |
| `--surface-elevated-foreground` on `--surface-elevated` | `normal-text` | `17.40:1` | `[x]` | `13.41:1` | `[x]` | AAA |
| `--popover-foreground` on `--popover` | `normal-text` | `17.40:1` | `[x]` | `12.39:1` | `[x]` | AAA |
| `--muted-foreground` on `--background` | `normal-text` | `6.59:1` | `[x]` | `7.57:1` | `[x]` |  |
| `--muted-foreground` on `--surface` | `normal-text` | `6.30:1` | `[x]` | `7.05:1` | `[x]` |  |
| `--muted-foreground` on `--surface-elevated` | `normal-text` | `6.93:1` | `[x]` | `6.33:1` | `[x]` |  |
| `--muted-foreground` on `--popover` | `normal-text` | `6.93:1` | `[x]` | `5.85:1` | `[x]` |  |
| `--primary-foreground` on `--primary` | `normal-text` | `17.40:1` | `[x]` | `16.03:1` | `[x]` | AAA |
| `--secondary-foreground` on `--secondary` | `normal-text` | `14.99:1` | `[x]` | `12.74:1` | `[x]` | AAA |
| `--destructive-soft-fg` on `--destructive-soft-bg` | `normal-text` | `7.91:1` | `[x]` | `9.20:1` | `[x]` | AAA |
| `--success-soft-fg` on `--success-soft-bg` | `normal-text` | `7.09:1` | `[x]` | `9.92:1` | `[x]` | AAA |
| `--warning-soft-fg` on `--warning-soft-bg` | `normal-text` | `7.75:1` | `[x]` | `10.22:1` | `[x]` | AAA |
| `--info-soft-fg` on `--info-soft-bg` | `normal-text` | `11.73:1` | `[x]` | `11.44:1` | `[x]` | AAA |
| `--link` on `--background` | `normal-text` | `16.53:1` | `[x]` | `16.03:1` | `[x]` | AAA |
| `--input border` on `--background` | `ui` | `3.30:1` | `[x]` | `4.37:1` | `[x]` |  |
| `--ring` on adjacent surface (`--surface`) | `ui` | `15.81:1` | `[x]` | `14.94:1` | `[x]` | Also checked on `--background` and `--surface-elevated` |
| `--cell-foreground` on `--cell-bg` | `normal-text` | `17.40:1` | `[x]` | `14.94:1` | `[x]` | AAA |
| `--cell-header-foreground` on `--cell-header-bg` | `normal-text` | `15.26:1` | `[x]` | `12.39:1` | `[x]` | AAA |
| `--ai-foreground` on `--ai-surface` | `normal-text` | `12.33:1` | `[x]` | `12.65:1` | `[x]` | AAA |
| `--muted-foreground` on `--surface-sunken` | `normal-text` | `6.08:1` | `[x]` | `8.01:1` | `[x]` | Workspace backdrop |
| `--muted-foreground` on `--muted` | `normal-text` | `6.08:1` | `[x]` | `6.66:1` | `[x]` | Chips, inactive tabs |
| `--accent-foreground` on `--accent` | `normal-text` | `14.99:1` | `[x]` | `11.71:1` | `[x]` | AAA |
| `--primary-foreground` on `--primary-hover` | `normal-text` | `12.63:1` | `[x]` | `18.12:1` | `[x]` | Hover state |
| `--link` on `--surface` | `normal-text` | `15.81:1` | `[x]` | `14.94:1` | `[x]` | AAA |
| `--link-hover` on `--background` | `normal-text` | `10.32:1` | `[x]` | `18.12:1` | `[x]` | AAA |
| `--selection-foreground` on `--selection` | `normal-text` | `17.40:1` | `[x]` | `16.03:1` | `[x]` | AAA |
| `--destructive-foreground` on `--destructive` | `normal-text` | `5.62:1` | `[x]` | `8.07:1` | `[x]` | Solid status fill |
| `--success-foreground` on `--success` | `normal-text` | `5.05:1` | `[x]` | `7.97:1` | `[x]` | Solid status fill |
| `--warning-foreground` on `--warning` | `normal-text` | `6.07:1` | `[x]` | `8.39:1` | `[x]` | Solid status fill |
| `--info-foreground` on `--info` | `normal-text` | `8.91:1` | `[x]` | `10.89:1` | `[x]` | Solid status fill |
| `--destructive-soft-fg` on `--cell-error-bg` | `normal-text` | `7.91:1` | `[x]` | `9.20:1` | `[x]` | AAA |
| `--primary-foreground` on `--primary-pressed` | `normal-text` | `19.44:1` | `[x]` | `12.70:1` | `[x]` | Pressed state |
| `--author-ai-foreground` on `--author-ai` | `normal-text` | `8.66:1` | `[x]` | `9.63:1` | `[x]` | AI tag |
| `--foreground` on `--author-ai-soft` | `normal-text` | `14.72:1` | `[x]` | `11.68:1` | `[x]` | Text on AI marker |
| `--author-guest-foreground` on `--author-guest` | `normal-text` | `5.15:1` | `[x]` | `6.32:1` | `[x]` | Guest pin number |
| `--foreground` on `--author-guest-soft` | `normal-text` | `15.65:1` | `[x]` | `13.80:1` | `[x]` | Text in guest bubble |
| `--author-ai-edge` on `--surface-elevated` | `ui` | `3.67:1` | `[x]` | `8.06:1` | `[x]` | AI rule beside text |
| `--author-guest` on `--surface-elevated` | `ui` | `5.15:1` | `[x]` | `5.61:1` | `[x]` | Guest pin edge |
| `--cell-active-border` on `--cell-bg` | `ui` | `17.40:1` | `[x]` | `14.94:1` | `[x]` |  |
| `--guide-line` on `--surface-sunken` | `ui` | `3.99:1` | `[x]` | `7.51:1` | `[x]` | Snap guides (magenta, functional color, not brand) |
| `--handle-border` on `--surface-sunken` | `ui` | `15.26:1` | `[x]` | `16.97:1` | `[x]` | Handle outline on canvas backdrop |
| `--chart-2` on `--surface-elevated` | `ui` | `7.58:1` | `[x]` | `5.91:1` | `[x]` | Slate: Light `#475569` (`7.20:1` on `--background`), Dark `#94A3B8` (`7.07:1` on `--background`) |
| `--chart-3` on `--surface-elevated` | `ui` | `5.55:1` | `[x]` | `6.63:1` | `[x]` | Warm Taupe: Light `#73665C` (`5.27:1` on `--background`), Dark `#B8A99A` (`7.92:1` on `--background`) |
| lowest `--chart-N` on `--surface-elevated` | `ui` | `5.18:1` | `[x]` | `5.91:1` | `[x]` | Light min is `--chart-5` (`#C2410C`); dark min is `--chart-2` (`#94A3B8`); labels/patterns still required |
| `--disabled-foreground` on `--disabled-bg` | `ui` | `2.84:1` | `[x]` | `3.11:1` | `[x]` | Exempt from text contrast, kept legible (≥ 2.5:1) |

> Ratios are computed from the hex values above with the WCAG 2.2 relative-luminance formula. Two decorative/non-text pairs intentionally sit below `3:1` and must never be used as sole control boundaries: `--author-ai` on white (`2.01:1`; use `--author-ai-edge` for rules) and `--ai-border` on `--surface-elevated` (`1.89:1` light / `2.54:1` dark; decorative edge around `--ai-surface`). Re-confirm with `axe-core` and a visual pass in CI before shipping, and re-run the log for every custom brand kit.

---

## 6. Spacing, Layout, Radius, Elevation & Layering

### 6.1 Spacing Scale Roles

| Token | Role | Value |
|---|---|---|
| `--space-0` | Flush / no gap | `0` |
| `--space-1` | Micro gap (icon-to-label tight, badge padding) | `0.25rem (4px)` |
| `--space-2` | Tight gap (compact button rows, form label-to-input) | `0.5rem (8px)` |
| `--space-3` | Default control gap / cell padding compact | `0.75rem (12px)` |
| `--space-4` | Default card / panel / section padding | `1rem (16px)` |
| `--space-6` | Group / dialog / major section gap | `1.5rem (24px)` |
| `--space-8` | Page region / spacious layout gap | `2rem (32px)` |
| `--space-12` | Marketing / hero vertical rhythm | `3rem (48px)` |

### 6.2 Layout Shell & Responsive Tokens

| Token | Role | Value |
|---|---|---|
| `--container-max` | Max reading / content container width | `72rem (1152px); reading column 44rem (704px)` |
| `--topbar-h` | Top header / toolbar height | `3.5rem (56px)` |
| `--sidebar-w` | Primary left navigation / thumbnail strip width | `15rem (240px); collapses to a 3.5rem rail below the lg breakpoint` |
| `--inspector-w` | Right inspector / properties panel width | `20rem (320px); becomes a bottom sheet below the md breakpoint` |
| `--bp-sm` / `--bp-md` / `--bp-lg` / `--bp-xl` | Responsive breakpoints | `40rem` / `48rem` / `64rem` / `80rem` (640 / 768 / 1024 / 1280px) |
| Viewport height | Use `dvh` instead of `vh` for mobile-safe full-height shells | Rule |
| Safe areas | Apply `env(safe-area-inset-*)` to sticky headers/bottom bars/drawers | Rule |

### 6.3 Radius & Border Widths

| Token | Role | Value |
|---|---|---|
| `--radius-none` | Sharp corners (dividers, flush full-bleed frames) | `0` |
| `--radius-sm` | Inputs, small buttons, menu items, inline tags | `0.25rem (4px)` |
| `--radius-md` | Default buttons, cards, popovers, table frames | `0.5rem (8px)` |
| `--radius-lg` | Dialogs, sheets, large containers, slide cards | `0.75rem (12px)` |
| `--radius-full` | Pills, avatars, status dots, circular icon buttons | `9999px` |
| `--border-w` | Standard hairline border width | `1px` |
| `--border-w-focus` | Focus / active selection ring width | `2px (with 2px offset)` |

### 6.4 Elevation (Shadows) & Z-Index Stack

| Token | Role | Light Value | Dark Value |
|---|---|---|---|
| `--shadow-none` | Flat surface | `none` | `none` |
| `--shadow-xs` | Subtle lift (buttons, inputs, thumbnails) | `0 1px 1px rgb(26 26 26 / 0.05)` | `0 1px 1px rgb(0 0 0 / 0.40)` |
| `--shadow-sm` | Cards, sticky bars | `0 1px 2px rgb(26 26 26 / 0.06), 0 1px 3px rgb(26 26 26 / 0.08)` | `0 1px 2px rgb(0 0 0 / 0.50), 0 1px 3px rgb(0 0 0 / 0.40)` |
| `--shadow-md` | Popovers, dropdowns, floating toolbars, toasts | `0 4px 8px -2px rgb(26 26 26 / 0.10), 0 2px 4px -2px rgb(26 26 26 / 0.06)` | `0 4px 10px -2px rgb(0 0 0 / 0.55), 0 2px 4px -2px rgb(0 0 0 / 0.40)` |
| `--shadow-lg` | Dialogs, modals, slide/document stage | `0 16px 32px -8px rgb(26 26 26 / 0.18), 0 4px 8px -4px rgb(26 26 26 / 0.08)` | `0 18px 36px -8px rgb(0 0 0 / 0.65), 0 4px 8px -4px rgb(0 0 0 / 0.45)` |

| Z-Index Token | Layer | Value |
|---|---|---|
| `--z-base` | Normal page content | `0` |
| `--z-sticky` | Sticky headers, table headers, toolbars | `10` |
| `--z-floating` | Floating selection bars, editor overlays | `20` |
| `--z-dropdown` | Popovers, menus, selects, comboboxes | `30` |
| `--z-modal` | Dialogs, drawers, command palette | `40` |
| `--z-toast` | Transient notifications | `50` |
| `--z-tooltip` | Tooltips (above modals when triggered inside) | `60` |

---

## 7. Motion & Interaction Tokens

| Token | Role | Duration | Easing |
|---|---|---|---|
| `--motion-fast` | Micro feedback (hover, focus, toggle, press) | `120ms` | `cubic-bezier(0.2, 0, 0, 1)` |
| `--motion-base` | Popovers, tabs, panels, drawers, accordion | `200ms` | `cubic-bezier(0.2, 0, 0, 1)` |
| `--motion-slow` | Major layout transitions, dialogs, view changes | `320ms` | `cubic-bezier(0.3, 0, 0, 1)` |

Rules:
- Wrap React apps using `motion` in `<MotionConfig reducedMotion="user">`.
- Include a CSS `@media (prefers-reduced-motion: reduce)` fallback that disables/minimizes non-essential transitions and animations.
- Avoid animating expensive layout properties when transform/opacity suffice.
- Direct manipulation on the slide canvas (typing, dragging, resizing, rotating) is never eased or delayed; the canvas updates on every pointer or key event. Motion tokens apply to chrome only.

---

## 8. RTL-Ready CSS & Logical Properties Standard

Never assume Left-to-Right layout when authoring reusable components or documents.

### 8.1 Document & Component Direction

- Set `dir="ltr"` or `dir="rtl"` (or `dir="auto"` for user-authored mixed content) at the **appropriate scope** — e.g., app shell vs. individual document/slide canvas can differ.
- Wrap unpredictable user-supplied strings inside `<bdi>` or apply `unicode-bidi: isolate` when mixed inside a different direction.
- Use `dir="ltr"` explicitly on technical values that must stay LTR inside RTL UI (URLs, code, emails, phone numbers, keyboard shortcuts).

### 8.2 Physical → Logical Property Mapping

| Never Use (Physical) | Use Instead (CSS Logical) | Tailwind Logical Utility |
|---|---|---|
| `margin-left` / `margin-right` | `margin-inline-start` / `margin-inline-end` | `ms-*` / `me-*` |
| `padding-left` / `padding-right` | `padding-inline-start` / `padding-inline-end` | `ps-*` / `pe-*` |
| `left` / `right` (positioning) | `inset-inline-start` / `inset-inline-end` | `start-*` / `end-*` |
| `text-align: left` / `right` | `text-align: start` / `end` | `text-start` / `text-end` |
| `border-left` / `border-right` | `border-inline-start` / `border-inline-end` | `border-s-*` / `border-e-*` |
| `border-top-left-radius` etc. | `border-start-start-radius` / `border-end-end-radius` | `rounded-ss-*` / `rounded-se-*` / `rounded-es-*` / `rounded-ee-*` |
| `float: left` / `right` | `float: inline-start` / `inline-end` | `float-start` / `float-end` |

### 8.3 Icons, Charts & Editor Controls in RTL

- **Mirror directional icons** (back/forward arrows, chevrons, sidebar collapse, list indentation, undo/redo where culturally appropriate) via `rtl:-scale-x-100`.
- **Do NOT mirror** checkmarks, clocks, logos, brand marks, media play/pause/skip (per platform convention), math symbols, or literal physical objects unless needed.
- **Keep physical geometry explicit** where absolute 2D coordinates are intentionally physical (e.g., drag/resize handles and `x/y` transform math on a fixed slide canvas), while keeping UI chrome and text blocks direction-aware.
- **Tables & cells:** use `text-start` for text, `text-end` for aligned numbers (with `tabular-nums`), and logical borders (`border-e` instead of `border-r`).

---

## 9. Iconography Standards (`lucide-react`)

| Token / Rule | Role | Value |
|---|---|---|
| Library | Single standard icon set | `lucide-react` |
| `--icon-xs` / `--icon-sm` / `--icon-md` / `--icon-lg` | Consistent icon sizing scale | `0.875rem` / `1rem` / `1.25rem` / `1.5rem` (14 / 16 / 20 / 24px) |
| `--icon-stroke` | Default stroke width | `1.75` (use `2` for icons at 14px) |
| Color binding | Icons inherit `currentColor` from paired foreground tokens | Rule |
| Accessibility | Decorative icons use `aria-hidden="true"`; icon-only buttons require `aria-label` | Rule |

---

## 10. Component & Cell Token Mapping

Map every shared component in `packages/ui` strictly to semantic tokens (never raw values):

| Component / Surface | Background Token | Text/Icon Token | Border Token | State Tokens |
|---|---|---|---|---|
| Primary Button | `--primary` | `--primary-foreground` | `--primary` | `--primary-hover`, `--ring`, `--disabled-*` |
| Secondary / Outline Button | `--secondary` / `--background` | `--secondary-foreground` / `--foreground` | `--border` | `--accent`, `--ring`, `--disabled-*` |
| Input / Select / Textarea | `--input-bg` | `--foreground` / `--muted-foreground` | `--input` | `--ring`, `--destructive`, `--disabled-*` |
| Card / Panel | `--surface-elevated` | `--surface-elevated-foreground` | `--border` | `--shadow-sm` |
| Dialog / Drawer / Sheet | `--popover` | `--popover-foreground` | `--border` | `--overlay-scrim`, `--shadow-lg` |
| Table Header Cell | `--cell-header-bg` | `--cell-header-foreground` | `--cell-border` | `--border-strong` |
| Table Data Cell (default / alt) | `--cell-bg` / `--cell-alt-bg` | `--cell-foreground` | `--cell-border` | `--cell-hover-bg`, `--cell-selected-bg` |
| Editable Cell (active / error / locked) | `--cell-editing-bg` / `--cell-error-bg` / `--cell-readonly-bg` | `--cell-foreground` / `--destructive-soft-fg` / `--muted-foreground` | `--cell-active-border` | `--ring` |
| Badge / Status Chip | `--<status>-soft-bg` | `--<status>-soft-fg` | `--<status>-soft-border` | Pair with icon/label |
| Toast / Notification | `--popover` or `--<status>-soft-bg` | `--popover-foreground` | `--border` | `--shadow-md` |
| AI Chat / Assistant Block | `--ai-surface` | `--ai-foreground` | `--ai-border` | Streaming skeleton via `--muted` |
| Visual Editor Overlay | `--handle-bg` | `--selection-foreground` | `--selection` / `--handle-border` | `--guide-line`, `--selection-soft` |

---

## 11. Implementation Binding (Tailwind v4 + CSS Vars)

Binding for the default Authorship theme in the single shared `@acme/ui` stylesheet (`packages/ui/tokens.css`). Values must match Sections 2 to 7; `packages/config/lib/ui.ts` validates these Authorship defaults and, from Phase 4, the runtime store can override them without a redeploy. [Phase 2 configuration](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#phase-2-and-phase-4-configuration)

```css
:root {
  color-scheme: light;
  --background: #FAF9F6;
  --foreground: #1A1A1A;
  --surface: #F5F4F0;
  --surface-foreground: #1A1A1A;
  --primary: #1A1A1A;
  --primary-foreground: #FFFFFF;
  --border: #E4E2DC;
  --ring: #1A1A1A;
  --chart-1: #1A1A1A;
  --chart-2: #475569;
  --chart-3: #73665C;
  --chart-4: #1F7A5A;
  --chart-5: #C2410C;
  --chart-6: #6B5B95;
  --font-sans: "Albert Sans Variable", "Noto Sans Devanagari Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-display: "Albert Sans Variable", "Noto Sans Devanagari Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: "Geist Mono Variable", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  /* The complete Light token set is defined in packages/ui/tokens.css. */
}

[data-theme="dark"] {
  color-scheme: dark;
  --background: #161614;
  --foreground: #F2F1ED;
  --surface: #1D1D1B;
  --surface-foreground: #F2F1ED;
  --primary: #F2F1ED;
  --primary-foreground: #161614;
  --border: #34342F;
  --ring: #F2F1ED;
  --chart-1: #F2F1ED;
  --chart-2: #94A3B8;
  --chart-3: #B8A99A;
  --chart-4: #4FC2A0;
  --chart-5: #FF8A5C;
  --chart-6: #B7A6E6;
  /* The complete Dark token set is defined in packages/ui/tokens.css. */
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

Bind runtime-editable brand/theme tokens through `packages/config/lib/ui.ts` (validated schema + change history + cache invalidation, per `finalstack.md` Section 4).

---

## 12. Pre-Ship Design Review Checklist

- [ ] No raw color literals or font names leaked into feature components (all routed through tokens).
- [ ] Every active light **and** dark token pair passes its target contrast ratio in Section 5.2.
- [ ] Keyboard focus (`:focus-visible`) is unmistakable on every interactive control in both modes.
- [ ] Status, validation, and charts do not rely on color alone.
- [ ] Fonts are self-hosted via `@fontsource` / `@fontsource-variable` with licenses verified and required scripts covered.
- [ ] Only `lucide-react` is imported for app icons (no accidental duplicate icon libraries).
- [ ] `dir="rtl"` checked on components/tables/icons using logical CSS properties (where RTL is enabled or planned).
- [ ] `prefers-reduced-motion`, mobile `dvh`/safe-area insets, and 200% zoom reflow verified.
- [ ] User-authored document/slide surfaces stay decoupled from app light/dark mode toggles.

---

## 13. UX Copy for State-Bearing Moments

Color, icons and text work together. Each message below says what happened and what to do next, in sentence case, with no exclamation marks and no blame. Buttons name the result.

| Moment | Message | Actions | Token set |
|---|---|---|---|
| Before generating | Ready to write 12 slides? This uses about 48 credits. You can edit the outline first. | `Generate` / `Edit outline` | `--primary` |
| Not enough credits | This deck needs about 48 credits and you have 30. | `Buy credits` / `Shorten outline` | `--warning-soft-*` |
| Brand kit and template conflict | Your brand kit and this template set different heading fonts. Choose one before you spend credits. | `Use brand kit font` / `Use template font` | `--warning-soft-*` |
| Generation stopped | Generation stopped. 7 of 12 slides are ready. | `Retry 5 slides` / `Keep 7 slides` | `--info-soft-*` |
| AI revision applied | AI revised 3 slides. | `Undo revision` | `--author-ai-soft` |
| AI-written content label | `AI` tag, accessible name "Written by AI" | none | `--author-ai` |
| Guest comment label | Numbered pin and the guest's name, for example "Priya (guest)" | `Reply` / `Resolve` | `--author-guest` |
| Comments turned off | Comments are turned off for this link. | none | `--info-soft-*` |
| Export failed | PDF export failed. Try again, or export as PPTX instead. | `Try again` / `Export PPTX` | `--destructive-soft-*` |
| Saved | Saved | none | `--success` with a check icon |
| Plan ended | Your plan has ended. You can still view and delete decks and revoke sharing. Renew to edit, export or use AI. | `Renew plan` | `--info-soft-*` |

Rules: lead with the outcome, give one clear next step, never rely on color alone, and keep error messages free of codes unless support needs them.
