# 17. Move through slides with thumbnails

Status: ready-for-agent

**What to build** — A person can swipe, scroll or use the keyboard to move through a set of slides, and a thumbnail strip stays in step with the main view.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] All Carousel exports, including `useCarousel`, run on UI SDK and keep their names and published labels. Any part that cannot be kept is recorded under Comments with the reason.
- [x] The main view and a thumbnail strip share the current page through one controller.
- [x] Free scrolling and several slides per page work.
- [x] Horizontal, vertical and right-to-left arrow keys move in the expected direction.
- [x] `embla-carousel-react` is gone from the package and the lockfile.

## Comments

Changes to the public surface:

- `useCarousel().carouselRef` is gone. It was Embla's own viewport ref, and UI SDK binds the viewport itself.
- `useCarousel().index` still counts from 0. The new `page`, `defaultPage` and `onPageChange` props count from 1, as UI SDK does. `total` counts pages, so it equals the slide count at one slide per page.
- `CarouselPrevious` and `CarouselNext` take UI SDK's button props plus `variant` and `size`, not Base UI's `ButtonProps`. At an end they use `aria-disabled` and stay focusable, so focus is not lost.
- Arrow keys, Home and End work while the slides have focus. Embla's wrapper also took arrow keys from the Previous and Next buttons.
- `CarouselItem` has no `render` prop, because it uses it to name the slide.
- New exports: `CarouselThumbnail` and `createCarouselController`. The main view and its thumbnails share one controller. The strip keeps its own scroll position, so it can move freely.
- New label `slidePosition`, "{position} of {total}". UI SDK writes this name in English unless the slide is named.
- A vertical carousel is as tall as its current page. `viewportClassName` on `CarouselContent` sets another height.

Paging needs a layout, so the browser stories under `Carousel` and `Catalog/Data Navigation and Recipes` cover it, not jsdom.

Known limit: with a mouse, a drag back to the last page springs forward again if it starts while the slides are still moving, for about half a second after a drag, a button or a key. UI SDK `0.1.0-beta.26` compares the drag with the last page it rested on, so it reports no change. Touch swipes use the browser's own scrolling, not this code. Check it again when the version changes.
