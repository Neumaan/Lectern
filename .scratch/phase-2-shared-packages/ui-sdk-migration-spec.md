# UI SDK migration

Status: ready-for-agent

[Phase 2 spec](spec.md#ui-sdk-decisions) · [Phase 2 decisions](decisions.md) · [D-027](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries) · [Design spec](../../docs/design.md)

## Problem Statement

The shared kit has a full set of shadcn/ui controls, but several of them fall short where Lectern needs them most: the workspace, the Slides editor and chat, on phones as well as desktops.

- Disclosures snap open instead of sliding.
- A progress bar with no known end looks finished.
- The command palette stays open after a command is chosen, and it has no nested pages or match highlighting.
- Menus and selects open as small floating lists on a phone, where the targets are hard to hit.
- The drawer ignores its snap points, and it always blocks the page behind it. An owner could not edit a slide with a small drawer open.
- The carousel has no linked thumbnail strip.

UI SDK does these better. Its default phone menu looks unfinished, though: it has no dimmed page behind it, no handle, no safe-area space and no clear way back from a submenu. The owner rejected that look.

## Solution

Replace eight shared controls with UI SDK versions behind the existing `@acme/ui` names: Resizable, Collapsible, Command, Menu, Context Menu, Drawer, Carousel and Select. They keep Lectern's tokens, labels and behavior, and they gain the missing features. On phones, Menu and Select open as a properly designed Lectern sheet.

Fix the two styling faults in the shadcn controls that stay. Add the eight approved new controls later, in the phase that first uses each one. Leave every other control alone.

| Group | Count | Controls |
|---|---|---|
| Replaced, first four choices | 4 | Resizable, Collapsible, Command, Menu |
| Replaced, approved after the evaluation | 4 | Drawer, Carousel, Select, Context Menu (joins Menu) |
| Added later, in the owning phase | 8 | Token Input, Trigger Menu, Chat Textarea, File Input, Color Picker, Segmented Control, Image Cropper, Tree |
| Kept, with a fix | 2 | Accordion, Progress |
| Packages removed | 3 | `react-resizable-panels`, `cmdk`, `embla-carousel-react` |

## User Stories

1. As an account owner, I want to drag the divider between panels, so that I can give the Deck or the chat more room.
2. As an account owner, I want to double-click a divider to reset it, or to hide and show a collapsible panel beside it, so that I can recover from a bad layout.
3. As an account owner, I want to collapse a panel by dragging it closed, so that I can focus on one Slide.
4. As an account owner, I want my panel layout remembered, so that the workspace looks the same when I return.
5. As a keyboard user, I want to move, collapse and restore a panel from its divider, so that I never need a mouse to change the layout.
6. As a screen reader user, I want each divider named and its position announced, so that I know what I am resizing.
7. As an account owner, I want research and thinking sections to slide open, so that I can follow where the new content came from.
8. As an account owner, I want browser search to find text in a closed section, so that I don't have to open every section to look for a word.
9. As a person who prefers reduced motion, I want sections, sheets and drawers to appear without movement, so that the app is comfortable to use.
10. As an account owner, I want the command palette to close after I choose a command, so that I can see the result at once.
11. As an account owner, I want matching letters highlighted in the command palette, so that I can see why a command is listed.
12. As an account owner, I want to find a command by a related word, so that I don't need to know its exact name.
13. As an account owner, I want a command to open a second page of choices, so that a long list such as export formats stays organized.
14. As a keyboard user, I want Backspace in an empty search to go back one page, so that I can correct a wrong turn.
15. As an account owner, I want a slow command to show that it is working and ignore repeat presses, so that I don't run it twice.
16. As an account owner, I want a clear message when no command matches, so that I know the search worked.
17. As an account owner on a phone, I want a menu to open as a sheet at the bottom of the screen, so that I can reach it with my thumb.
18. As an account owner on a phone, I want the page behind the sheet dimmed, so that it is clear which part is active.
19. As an account owner on a phone, I want a visible handle and a downward swipe to close the sheet, so that it behaves like other apps on my phone.
20. As an account owner on a phone, I want every menu row at least 44 pixels tall, so that I don't press the wrong action.
21. As an account owner on a phone, I want the last row clear of the home indicator, so that I can press it.
22. As an account owner on a phone, I want a submenu to say where I am and offer a way back, so that I don't get lost.
23. As an account owner on a phone, I want a long menu to scroll inside its sheet, so that I can reach every action.
24. As an account owner on a desktop, I want menus to stay small and open beside the button, so that they don't cover my work.
25. As an account owner, I want destructive actions to look different from the rest, so that I don't delete a Deck by mistake.
26. As an account owner, I want a menu to stay open while a chosen action is running, so that I can see its progress.
27. As an account owner, I want to right-click a Slide for its actions, so that I can work quickly on a desktop.
28. As a touch user, I want a long press to open the same actions, so that I have the same options without a mouse.
29. As a keyboard user, I want to open those actions with Shift+F10, so that right-click actions are not limited to a mouse.
30. As a keyboard user, I want Escape to close only the top layer, so that closing a menu doesn't close the dialog under it.
31. As a keyboard user, I want focus returned to the button I started from, so that I can carry on from the same place.
32. As an account owner on a phone, I want an editing drawer to rest at more than one height, so that I can balance the controls against the Slide.
33. As an account owner on a phone, I want to edit the Slide while the drawer is small, so that I don't have to close it for each change.
34. As a keyboard user, I want to change the drawer's height from its handle, so that dragging is not the only way.
35. As an account owner, I want sliders and color areas inside a drawer to keep their own drags, so that the drawer doesn't move by accident.
36. As an account owner, I want to choose a thumbnail to jump to a Slide, so that I can move through a long Deck quickly.
37. As a guest, I want to swipe between Slides, so that viewing a Deck on a phone feels natural.
38. As a screen reader user, I want the carousel to say which Slide I am on, so that I can keep my place.
39. As an account owner on a phone, I want a select to open in the same sheet as a menu, so that the app feels consistent.
40. As an account owner, I want to pick an option by typing its first letters, so that long lists are quick to use.
41. As an account owner, I want the settings forms to keep my phone's own picker, so that familiar screens don't change.
42. As an account owner, I want a progress bar with no known end to look unfinished, so that I don't think the work is done.
43. As a person reading right to left, I want arrows, swipes and submenus to follow my direction, so that the controls make sense.
44. As a person using Light or Dark, I want the new controls to match the rest of Lectern, so that nothing looks out of place.
45. As a developer, I want the current component names and props to keep working, so that I don't have to learn a second library.
46. As a developer, I want UI SDK used in one package only, so that a beta change is fixed in one place.
47. As a staff member, I want the words in these controls to come from the published labels, so that copy can change without a release.

## Implementation Decisions

- **One boundary.** Only `@acme/ui` imports UI SDK. Apps use the kit's names. Both UI SDK packages are pinned to the exact version `0.1.0-beta.26`.
- **Same public names.** Existing exports, `data-slot` values and props keep working wherever UI SDK can support them. A ticket records any prop that has to change. No app screen uses the eight controls today, so a justified change is cheap.
- **Styles.** The kit publishes one stylesheet that loads UI SDK's cascade layer. The workspace and Storybook import it before Tailwind, so Lectern's styles always win. UI SDK's optional default theme is never loaded, because it restyles plain links, code and focus rings.
- **Tokens.** Every part uses Lectern's semantic tokens, motion durations and focus ring. No raw colors.
- **Labels.** Every word a control adds by itself comes from the published labels. New words, such as the way back from a submenu, become new labels with defaults.
- **Phone sheet.** Menu and Select share one sheet design:
  - a dimmed page behind it, using the overlay token
  - a surface with rounded top corners and a small centered handle
  - rows at least 44 pixels tall, with the bottom safe area kept clear
  - scrolling inside the sheet when the content is tall
  - a back row at the top of a submenu that names the level it leaves
  - no movement when reduced motion is on
- **When the sheet appears.** Menu and Select use `presentation="auto"`: a sheet on small touch screens and a popover elsewhere. Context menus stay popovers, which is UI SDK's own rule.
- **Command palette closes on choice.** The palette dialog closes when a command is chosen. A caller can opt out. Opening a nested page does not close it.
- **One menu library.** Context Menu keeps its export names and is built on UI SDK's context trigger, sharing its parts with Menu. Menubar stays on Base UI, so the shared Base UI overlay helpers stay too.
- **Drawer.** It gains snap points and a threshold below which the page stays usable. Its handle works by keyboard. A drawer without snap points behaves as it does now.
- **Carousel.** It gains free scrolling, several slides per page and a controller that links a thumbnail strip to the main view. Reordering Slides is a separate behavior and is not part of it.
- **Select.** The Base UI version is replaced. `NativeSelect` stays for settings forms.
- **Experimental parts.** UI SDK marks Menu, Image Cropper, Color Picker and Segmented Control as experimental. The kit's contract tests are the guard against a changed API.

### Delivery

The tickets form one stack, in this order. Each is its own branch on top of the one before, and each stays under 400 changed lines.

| Ticket | Scope | Blocked by |
|---|---|---|
| [11](issues/11-ui-sdk-foundation-and-kept-fixes.md) | Packages, styles, Collapsible, and the Accordion and Progress fixes | None |
| [12](issues/12-migrate-resizable.md) | Resizable | 11 |
| [13](issues/13-migrate-command.md) | Command | 11 |
| [14](issues/14-migrate-menu-and-context-menu.md) | Menu, Context Menu and the phone sheet | 11 |
| [15](issues/15-migrate-drawer.md) | Drawer | 11 |
| [17](issues/17-migrate-carousel.md) | Carousel | 11 |
| [18](issues/18-migrate-select.md) | Select | 14, for the shared phone sheet |
| [16](issues/16-phase-gated-ui-sdk-additions.md) | The eight later additions | The owning phase |

## Testing Decisions

- **What a good test is.** It uses a control the way a person does and checks what they would notice: roles, names, open or closed, focus, the value reported to the caller. It does not check UI SDK's internals. Class names are checked only where the class is the behavior, such as a panel's height.
- **One main seam: the public exports of `@acme/ui`.** Existing Vitest and Testing Library suites already test every control through this entry with the published labels. Each ticket extends the suites for its own control and replaces assertions tied to the old library's markup.
- **Second existing seam: the Storybook stories in a real browser.** It covers what a simulated DOM cannot: layout, swipes, top-layer stacking, snap points and accessibility checks. The stories already fail on accessibility errors.
- **Checks in a real browser at phone and desktop size.**
  - Menu and Select open as a sheet on a phone and as a popover on a desktop, in Light and Dark.
  - Escape closes only the menu when it is inside a Base UI dialog or sheet, and focus returns to its trigger.
  - The page behind a small drawer accepts a press, and the page behind a tall one does not.
- **Prior art.** The label suites publish a marked label for every key and fail if a control shows its own words. The overlay and navigation contract suites cover focus, dismissal and separators.
- **At the end of the stack.** `pnpm check`, `pnpm knip`, `pnpm dup` and `pnpm deps:check` once, plus the Storybook browser suite and the end-to-end accessibility suite.

## Out of Scope

- The eight later additions. Ticket 16 assigns each to its phase.
- The Slides canvas behaviors. Phase 12 compares them with `react-moveable`, and UI SDK has no free rotation.
- Toolbar and Number Input. Base UI already provides both.
- Every other shared control, including Dialog, Sheet, Popover, Hover Card, Combobox, Tabs, Toggle Group and Menubar.
- Using the new controls on an app screen. The owning phases do that.
- Reordering Slides by dragging.

## Further Notes

- The comparison page on `test/ui-sdk-comparison` is a throwaway. None of it is part of this stack.
- UI SDK is in beta. Upgrade it on purpose, in its own change, with the contract suites run against the new version.
- The owner approved the plan on 2026-12-29 and chose the redesigned phone sheet over keeping the old menu. They also chose to close the palette after a command.
