# Marketing site design spec

Status: ready-for-agent

[Decisions](decisions.md#round-6-design-sign-off) · [Phase specification](spec.md) · [Design system](../../docs/design.md) · [Glossary](../../GLOSSARY.md)

This spec covers how the public site looks, moves and is tested. [The phase specification](spec.md) covers what each page does. Read [the skills list](#skills-to-read-first) before starting a ticket.

![The approved design on a desktop screen, light above dark](design/desktop.webp)

![The approved design on a phone, light above dark](design/phone.webp)

## Problem Statement

A **Visitor** arrives with a talk to give and no idea what Lectern does. Other sites in this market show a grid of features and a stock screenshot, so the **Visitor** still can't tell what they would get back. The current home page is two links and a sentence.

The owner wants the site to be elegant and editorial, easy to use like a good SaaS site, and surprising in a few places. It must look like it belongs to a product that makes slides.

## Solution

The homepage is a demonstration. The **Visitor** reads one paragraph. As they scroll, its sentences become an outline, then five slides, then a full-screen presentation, then files to download. The sentences never disappear, so the **Visitor** sees their own words carried through.

The header turns into a small bar that shows which step the **Visitor** is on. The footer is the same deck folded into a paper booklet, with the links printed on its panels. Everything between them is calm: white page, black text, large type.

## User Stories

### Understanding Lectern

1. As a **Visitor**, I want to see a paragraph become a **Deck**, so that I understand Lectern without reading a feature list.
2. As a **Visitor**, I want the same sentences to stay visible at every step, so that I trust my words won't be replaced.
3. As a **Visitor**, I want to see what the AI added, marked in amber with an `AI` tag, so that I know which parts to check.
4. As a **Visitor**, I want to jump straight to a step from the header, so that I don't have to scroll through the whole story.
5. As a **Visitor**, I want to scroll at my own speed and go backwards, so that the page never takes control away from me.
6. As a **Visitor**, I want the sample labelled as a sample, so that I don't mistake it for a customer's work.
7. As a **Visitor**, I want to try different **Themes** on one slide, so that I see how styling works before paying.
8. As a **Visitor**, I want to see a guest's comment on a slide, so that I know other people can respond.
9. As a **Visitor**, I want to see which file formats I can take away, so that I know my colleagues can open the **Deck**.
10. As a **Visitor**, I want answers to common questions on the homepage, so that I don't need to contact support.
11. As a **Visitor**, I want only features that work today described, so that I'm not disappointed after paying.

### Getting around

12. As a **Visitor**, I want the usual links in the usual order, so that an unusual design doesn't slow me down.
13. As a **Visitor** on a phone, I want one menu button with every link, so that I can reach any page with my thumb.
14. As a **Visitor**, I want the menu to show real slides beside the links, so that browsing feels like opening the product.
15. As a **Visitor**, I want links to open in a new tab and to be copied, so that the site behaves like any other site.
16. As a **Visitor**, I want the back button to return me to where I was, so that I don't lose my place.
17. As a signed-in **Account owner**, I want **Open workspace** in place of **Sign in** and **Get started**, so that I can get back to work.
18. As a **Visitor**, I want to read the site in light or dark, so that it suits my eyes and my room.
19. As a returning **Visitor**, I want my light or dark choice remembered, so that I set it once.

### Choosing and starting

20. As a **Visitor**, I want **Get started** always within reach, so that I can sign up the moment I'm ready.
21. As a **Visitor**, I want to compare all three **Plans** at a glance, so that I can pick one without a table of ticks.
22. As a **Visitor**, I want the recommended **Plan** marked, so that I have a sensible default.
23. As a **Visitor**, I want prices to match what checkout charges, so that there's no surprise.
24. As a **Visitor**, I want to browse **Starter templates** sideways, so that I can judge the quality of the designs quickly.
25. As a **Visitor** before launch, I want to be told that Lectern is invitation-only, so that I don't try to sign up and fail.

### Access

26. As a keyboard user, I want every link and button reachable in reading order with a visible outline, so that I can use the site without a mouse.
27. As a keyboard user, I want focus to stay in an open menu and return to the button that opened it, so that I never get lost behind it.
28. As a screen reader user, I want the paragraph, outline and captions read once and in order, so that moving pieces don't repeat at me.
29. As a person sensitive to motion, I want the story laid out as still sections, so that the page doesn't make me ill.
30. As a person with low vision, I want to zoom to 200% without losing any button, so that I can read comfortably.
31. As a color-blind **Visitor**, I want AI and guest marks to carry words as well as color, so that I can tell them apart.
32. As a **Visitor** without JavaScript or on a poor connection, I want all the text and links anyway, so that the page is still useful.
33. As a **Visitor** on a cheap phone, I want the page to load fast and scroll smoothly, so that I stay.
34. As a **Visitor** holding a phone sideways, I want the headline and brief to fit, so that I can start reading.
35. As a Hindi reader, I want headings that don't clip their marks, so that the text is legible when translations arrive.

### Running the site

36. As a **Staff member**, I want to change headlines, captions, links and section order without a deploy, so that I can fix wording the same day.
37. As a **Staff member**, I want text that is too long to be refused before publishing, so that I can't break the layout.
38. As a **Staff member**, I want hidden sections to leave no gap, so that unfinished pages stay private.
39. As a **Staff member**, I want to preview both appearances at phone, tablet and desktop widths, so that I see what **Visitors** will see.
40. As the project owner, I want the sample deck remade in Lectern before launch, so that the homepage shows real output.
41. As the project owner, I want the site in the same colors as the product, so that signing up doesn't feel like changing companies.

## Implementation Decisions

### Page structure

The homepage follows [Q20](decisions.md#positioning-and-homepage). The design covers most sections. Build the last two in the same style.

| Section | In the design |
| --- | --- |
| Hero and signup action | Headline above the brief. **Get started** sits inside the brief's box |
| Walkthrough and how it works | The story: Brief, Outline, Slides, Room, Files |
| Capabilities | One slide with **Theme** buttons, beside four short descriptions |
| Templates | A row that scrolls sideways. Hidden until real **Starter templates** exist |
| Examples | Not drawn yet. Large slides, two per row, title and use below. Hidden until real **Examples** exist |
| Pricing | Three full-width rows. The recommended **Plan** is a solid ink row |
| Common questions | Not drawn yet. Plain rows divided by lines, like pricing. Each opens in place |
| Final signup and footer | One large headline, then the folded booklet |

Before launch, **Get started** gives way to **Sign in**, and the brief's box carries the invitation notice.

### Modules

Keep each of these behind a small interface. Other code passes data in and gets a result back.

- **Story layout.** Takes the screen size, the measured width of each phrase and the scroll progress. Returns the position, size and opacity of every phrase and slide. It touches no page elements, so it can be tested alone.
- **Story view.** Measures the text, asks the story layout for a frame and applies it. It holds no numbers of its own.
- **Sample deck.** One source for the brief, the five phrases, the pictures and the colors. The story, the menu, the **Theme** demonstration and the booklet all read it. Replacing the hand-drawn deck means replacing this one module.
- **Site frame.** Header, menu, booklet footer, skip link and appearance switch, shared by every public page.
- **Marketing settings.** The settings contract for copy, links, order and visibility. It owns the limits and the reasons for refusing a value. [Ticket 11](issues/11-marketing-settings.md)

Build with Astro components and small scripts. No React on these pages and no animation library: the prototype does everything in about 9.5 KB of compressed script. Starlight keeps the help pages. Public pages outside Starlight must join the shared route list so that every audit covers them.

The words, pictures and colors of the sample deck change together in a release, because a new sentence needs a new picture. Everything around it is a **Runtime setting**.

### The story

These values come from the prototype. They are the part prose can't carry.

```text
progress   = scroll position through the story x 4.35     0 Brief, 1 Outline, 2 Slides, 3 Room, 4 Files
each step  = still for the first 28%, then moves with an ease-in-out curve
stagger    = phrase k starts 5% x k later
story size = 7.6 screens tall, pinned for 6.6 of them
```

- A phrase is one element for the whole story. Never fade one copy out and another in.
- **Brief to Outline** moves the phrases to their rows first and sideways second, so that lines never cross. When a phrase is split over two lines in the brief, reverse the order: join it up sideways, then move its line.
- The words around the phrases, the headline and the brief's box fade out before anything moves.
- In **Room**, the "Move it to 8:30" slide fills the screen and its `AI` tag fades out.
- In **Files**, the slides stack and a blue guest comment appears.
- Move slides with transforms. The prototype changes their left, top, width and height on every frame, which is slow on phones.
- If staff publish new copy after the page loads, measure again.

**When the story doesn't run.** Show the five steps as ordinary sections, one after another, with no pinning. Do this without JavaScript, when the **Visitor** asks for reduced motion, and when the screen is shorter than 600 px. This is also the HTML the server sends. The script upgrades it.

### Header, menu and footer

- The header is full width at the top of the page. During the story it narrows to a floating bar with the five steps and **Get started**. After the story it returns to full width.
- Don't swap the links for the steps while keyboard focus is on one of them.
- The menu opens as two folded sheets from the top. The first has large links, the second has slides. Use the browser's own dialog element so that focus is held, the page behind is inert, `Escape` closes it and focus returns.
- The booklet has five panels: **Your turn**, Product, Resources, Company and Legal. It starts flat in the HTML and folds only while it scrolls into view. On phones the panels are stacked rows.
- Navigation uses real links. Buttons are only for the steps, the menu, the **Theme** choices and the appearance switch.

### Color

The site uses the [design system](../../docs/design.md) tokens with two site-only differences: light `--background` and `--surface-sunken` are white. [Ticket 14](issues/14-site-shell.md) adds these to the variant table in the design system, so its "never pure white" rule stays true for the app. Dark values don't change.

| Color | Where it is allowed |
| --- | --- |
| Ink | Text, buttons, links, focus and the recommended **Plan** |
| Amber | Only AI marks: `AI` tags, the picture labels in the outline and the highlighted AI sentence |
| Blue | Only the guest comment |
| Success green | Only the "Version saved" badge, with its tick |
| Violet, slate, orange, green, taupe | The sample deck, **Theme** choices and booklet |

| Slide and panel | Background | Words | Contrast |
| --- | --- | --- | --- |
| Sleep · Your turn | `#6B5B95` | `#FAF9F6` | 5.61 |
| First bell · Product | `#475569` | `#FAF9F6` | 7.20 |
| Move it · Resources | `#FF8A5C` | `#1A1A1A` | 7.49 |
| Buses · Company | `#1F7A5A` | `#FAF9F6` | 5.00 |
| Vote · Legal | `#73665C` | `#FAF9F6` | 5.27 |

Slides look the same in both appearances. Give white and near-white slides a 1px `--border` so they don't melt into the page. Define slide colors as deck tokens, never as raw values in a component.

### Light and dark

The site opens in light for everyone, including **Visitors** whose device is dark. The switch is in the footer and the phone menu. The choice is remembered on that device and applied before the first paint. Help pages follow the same rule. This replaces Starlight's automatic default and the tests that expect it. The workspace keeps its own setting.

### Type, spacing and motion

Albert Sans throughout, weight 500 for display text.

| Text | Size | Line height and tracking |
| --- | --- | --- |
| Hero headline | `clamp(50px, 8vw, 128px)`, 13.6vw on phones | 1 and -0.035em |
| Section headline | `clamp(42px, 6.4vw, 100px)` | 1 and -0.035em |
| Step headline | `clamp(40px, 4.9vw, 78px)` | 1 and -0.035em |
| Footer headline | `clamp(46px, 7.6vw, 122px)` | 1 and -0.035em |
| **Plan** name and price | `clamp(34px, 4vw, 60px)` | 1 and -0.04em |
| Body | 17 to 19px | 1.5 and 0 |
| Buttons and header links | 16 to 17px | Normal |

- These sizes are larger than the app's display token. Add them as site tokens rather than changing the app's.
- For Hindi, use the design system's taller line heights and no tracking.
- Balance short headlines with CSS. Don't put line breaks in the copy.
- Buttons are at least 44px tall with an 8px radius. The brief's box and floating header use 12px.
- Hover, menu and fold movements use the design system's motion tokens. Only the story follows the scroll position.

### Copy

Approved wording. Keep it as the default settings.

| Place | Text |
| --- | --- |
| Hero | Write one paragraph. Leave with the deck. |
| Outline | First, an outline. Your sentences, in an order you can change. Nothing is written until you approve it. |
| Slides | Then the slides. Your words stay yours. Lectern draws each picture and tags it, so you always know which is which. |
| Room | Present from the browser, full screen, with your notes on your side. |
| Files | Then it's a file. |
| Capabilities | Change its clothes, not its argument. |
| Templates | Or borrow a good one. |
| Pricing | Pay for how much you make. |
| Footer | Start with a paragraph. |
| Story label | Sample deck |
| Invitation notice | Lectern is open by invitation for now. If you have one, sign in. |

Write a button as the action it takes: **Choose Plus**, not **Select**. An error says what happened and what to do next. Use one word for one thing, from the glossary. Describe a capability only while its setting is on. Prices, savings and **Slide ranges** come from the **Billing catalog** and measured costs. The prototype's numbers are samples.

### Speed

- Keep every existing Lighthouse limit: performance 95, accessibility 100, largest paint 2.5 s, layout shift 0.1, blocking time 200 ms.
- The existing cap for a site page is 100 KiB of compressed script. Aim for 20 KiB for the story and site frame together.
- Draw the slides as inline SVG. Load one font file before the headline.

## Fix these while building

The prototype was audited on 2026-12-30 with axe, the keyboard, reduced motion, no JavaScript, 320px and a sideways phone. WCAG 2.2 AA is the target.

| # | Problem in the prototype | Rule | Severity | Fix |
| --- | --- | --- | --- | --- |
| 1 | Focus leaves the open menu and doesn't return to the button that opened it | 2.4.3 | Critical | Native dialog |
| 2 | The page is empty without JavaScript | | Critical | Server-rendered sections |
| 3 | Reduced motion still pins 7.6 screens | 2.3.3 (AAA) | Major | Ordinary sections |
| 4 | Links are buttons | 4.1.2 | Major | Real links |
| 5 | No skip link | 2.4.1 | Major | Add one as the first stop |
| 6 | While folded, 10 footer links are too narrow and 4 report 2.2 contrast | 2.5.8, 1.4.3 | Major | Start flat, fold on approach |
| 7 | The brief is read as separate pieces | 1.3.1, 1.3.2 | Major | One readable copy. Hide the moving copy from screen readers |
| 8 | The main heading is hidden after the first step | Best practice | Major | Keep it available to screen readers |
| 9 | A sideways phone cuts off the headline | 1.4.10 | Major | Ordinary sections under 600px tall |
| 10 | At 320px the Menu button touches the edge and "Scroll to build it." touches **Get started** | 1.4.10 | Minor | Drop the hint, tighten the header |
| 11 | Footer links are 35 to 39px tall | Design system | Minor | 44px on touch screens |
| 12 | Phones don't show the AI picture labels in the outline | | Minor | Put the label under the sentence |

Text contrast passes in both appearances, and 320px has no sideways scrolling.

## Testing Decisions

The owner agreed to three places to test. Don't add a fourth without asking.

| Seam | Catches | Misses |
| --- | --- | --- |
| The built site in a real browser | What a **Visitor** sees and does | Which rule caused a failure |
| The marketing settings contract | A bad value before it's published | How the value looks |
| The story layout | Overlaps at any scroll position and screen size | Whether the movement feels right |

A good test here describes what a **Visitor** gets and survives a redesign of the code. Write one failing test, make it pass, then write the next. Take expected values from this spec, never from the code under test.

**Built site.** Extend the existing browser tests, which already cover axe, tab order, screenshots, font swap, script size and Lighthouse.

- Each step button takes the **Visitor** to its step, and scrolling back returns to the brief.
- With reduced motion, without JavaScript and at 844 by 390, all five steps are readable without pinning.
- Run axe at the top, in each step, with the menu open and at the footer, in both appearances. An audit at the top alone misses most of the page.
- The menu holds focus, closes with `Escape` and returns focus.
- A device set to dark still opens in light. A changed choice survives a reload.
- Only AI marks are amber and only guest marks are blue.
- Hidden sections leave no link, gap or sitemap entry.

**Marketing settings.** Follow the existing settings tests. Refuse text over its limit, HTML, unknown pages, two items with the same position, and a recommended **Plan** that isn't in the catalog. Accept the approved copy above.

**Story layout.** Assert facts about the result, not the formula. Check many scroll positions at 360 by 800, 768 by 1024 and 1440 by 900, with short and longest allowed text.

- Two phrases never overlap. The halves of a phrase stay in order.
- At the five rest positions, every visible phrase is inside the screen.
- In Slides, no two slides overlap and each phrase is inside its own slide.
- The same progress always gives the same frame, scrolling down or up.

Use real phrase widths recorded from the browser as test input. Mock nothing of ours.

## Out of Scope

- The workspace, checkout, emails and staff console screens
- Changing the app's colors, including its Paper background
- Generating slides, or accepting a brief, on the homepage
- Animation, scroll and 3D libraries
- Translating the site. It must be ready for longer text and Hindi
- Analytics, cookie banner, customer quotes and customer numbers
- The status page provider

## Skills to read first

The owner asked that every agent building this site use these skills. In Claude Code, call the skill by name. In any other tool, open the file and follow it. `~` is the home folder. `*` stands for a folder name that differs on each machine.

| Skill | File | Also read | Use it for |
| --- | --- | --- | --- |
| `tdd` | `~/.claude/skills/tdd/SKILL.md` | `tests.md`, `mocking.md` | Every ticket. One failing test at a time, at the three places above |
| `codebase-design` | `~/.claude/skills/codebase-design/SKILL.md` | `DEEPENING.md`, `DESIGN-IT-TWICE.md` | Shaping the five modules |
| `domain-modeling` | `~/.claude/skills/domain-modeling/SKILL.md` | `GLOSSARY-FORMAT.md`, `ADR-FORMAT.md` | New words and lasting choices |
| `ui-ux-pro-max` | `~/.claude/skills/ui-ux-pro-max/SKILL.md` | `references/quick-reference.md` sections 1 to 7 and 9, and the final checklist in `references/pro-rules.md` | Looking up a rule while building. Search with `--stack astro` or `--domain ux` |
| `design:accessibility-review` | `~/.claude/plugins/synced/*/*/skills/accessibility-review/SKILL.md` | | Before each page ticket is done |
| `design:design-critique` | `~/.claude/plugins/synced/*/*/skills/design-critique/SKILL.md` | | Comparing a finished page with the approved pictures |
| `design:design-system` | `~/.claude/plugins/synced/*/*/skills/design-system/SKILL.md` | | Adding the site tokens and finding raw values |
| `design:ux-copy` | `~/.claude/plugins/synced/*/*/skills/ux-copy/SKILL.md` | | Any text not in the copy table |
| `unslop` | `~/.claude/skills/synced/*/unslop/SKILL.md` | | A last pass over every visible sentence |
| `pptx` | `~/.claude/skills/synced/*/pptx/SKILL.md` | `scripts/slide_text.py`, `scripts/thumbnail.py`, `scripts/office/validate.py` | [Ticket 27](issues/27-real-sample-deck.md) only, to check the exported file |
| `to-spec` | `~/.claude/skills/to-spec/SKILL.md` | | Changing this spec |

**When they disagree.** Follow the closest applicable `AGENTS.md` for repository rules. For design choices, follow the owner's decisions first, then the design system, then this spec. The following cases illustrate that order.

- `ui-ux-pro-max` suggests glass effects, a blue palette and GSAP for SaaS sites. Don't use them. Use its rules, not its styles.
- `accessibility-review` cites WCAG 2.1. This project uses 2.2 AA.
- `pptx` has its own palettes and font advice. The sample deck keeps the colors above.

| Tickets | Skills beyond `tdd` |
| --- | --- |
| [11 Settings](issues/11-marketing-settings.md), [12 Preview](issues/12-preview-settings.md) | `codebase-design`, `domain-modeling` |
| [14 Site frame](issues/14-site-shell.md) | `codebase-design`, `design-system`, `ui-ux-pro-max`, `accessibility-review` |
| [15 Homepage](issues/15-home.md) | All except `to-spec` and `pptx` |
| [16 Pricing](issues/16-pricing.md), [17 Templates](issues/17-templates-gallery.md), [18 Examples](issues/18-examples.md), [19 Features](issues/19-features-page.md) | `ui-ux-pro-max`, `ux-copy`, `unslop`, `accessibility-review`, `design-critique` |
| [20 Help](issues/20-help.md), [21 Changelog](issues/21-changelog.md), [22 Legal](issues/22-legal-pages.md) | `ux-copy`, `unslop`, `accessibility-review` |
| [27 Real sample deck](issues/27-real-sample-deck.md) | `pptx`, `design-critique` |

## Further Notes

- The working prototype is `home-paragraph.prototype.html` on the local branch `prototype/phase8-lectern`. Run the site in development and open `/?variant=L2`. The branch is a reference. Don't merge it or copy its code: it has the problems listed above.
- The five slides are hand-drawn. They carry the label **Sample deck** until [ticket 27](issues/27-real-sample-deck.md) replaces them, which must happen before public launch.
- The sleep figure in the sample, 8 to 10 hours for teenagers, is the American Academy of Sleep Medicine's recommendation. Add the source to the real deck.
