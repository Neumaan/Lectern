// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MIN_PINNED_HEIGHT } from "./story-layout.ts";
import { initStoryView } from "./story-view.ts";

let cleanup: (() => void) | undefined;
let prefersReduced = false;

function installMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({
      get matches() {
        return prefersReduced;
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

function buildStoryMarkup(preset = "story"): string {
  return [
    '<div class="site-story-track">',
    '<button type="button" data-story-step="0">Brief</button>',
    '<button type="button" data-story-step="2">Slides</button>',
    "</div>",
    `<section data-story data-motion-preset="${preset}" data-story-mode="still">`,
    '<div class="story-still-sections"><div data-still-step="0"><a href="/sign-up">Get started</a></div><div data-still-step="2"></div></div>',
    '<div class="story-pinned-stage"><div class="stage-paper"></div><div class="stage-rows"></div><div class="stage-guest-comment"></div></div>',
    "</section>",
  ].join("");
}

beforeEach(() => {
  prefersReduced = false;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  installMatchMedia();
  document.body.innerHTML = buildStoryMarkup();
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

test("stays in still mode under reduced motion", () => {
  prefersReduced = true;
  cleanup = initStoryView();
  const story = document.querySelector<HTMLElement>("[data-story]");
  expect(story?.dataset["storyMode"]).toBe("still");
});

test("stays in still mode when viewport height is below MIN_PINNED_HEIGHT", () => {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: MIN_PINNED_HEIGHT - 1 });
  cleanup = initStoryView();
  const story = document.querySelector<HTMLElement>("[data-story]");
  expect(story?.dataset["storyMode"]).toBe("still");
});

test("upgrades to pinned mode when allowed and responds to step button clicks and site:copy-updated", () => {
  const scrollToSpy = vi.fn();
  Object.defineProperty(window, "scrollTo", { configurable: true, value: scrollToSpy });
  const story = document.querySelector<HTMLElement>("[data-story]");
  if (story) Object.defineProperty(story, "offsetHeight", { configurable: true, value: 4000 });

  cleanup = initStoryView();
  expect(story?.dataset["storyMode"]).toBe("pinned");
  const stillLink = story?.querySelector<HTMLAnchorElement>(".story-still-sections a[href]");
  expect(stillLink?.tabIndex).toBe(-1);

  const stepTwo = document.querySelector<HTMLButtonElement>('[data-story-step="2"]');
  stepTwo?.click();
  expect(scrollToSpy).toHaveBeenCalledTimes(1);

  prefersReduced = true;
  document.dispatchEvent(new Event("site:copy-updated"));
  expect(story?.dataset["storyMode"]).toBe("still");
  expect(stillLink?.hasAttribute("tabindex")).toBe(false);
});

test("stays in still mode when no pinned stage element is rendered", () => {
  document.body.innerHTML = [
    '<section data-story data-motion-preset="story" data-story-mode="still">',
    '<div class="story-still-sections"><div data-still-step="1"></div></div>',
    "</section>",
  ].join("");
  const story = document.querySelector<HTMLElement>("[data-story]");
  cleanup = initStoryView();
  expect(story?.dataset["storyMode"]).toBe("still");
});

test("scrolls the matching still section into view on step button click in still mode", () => {
  prefersReduced = true;
  const scrollIntoView = vi.fn();
  const target = document.querySelector<HTMLElement>('[data-still-step="2"]');
  if (target) Object.defineProperty(target, "scrollIntoView", { configurable: true, value: scrollIntoView });

  cleanup = initStoryView();
  document.querySelector<HTMLButtonElement>('[data-story-step="2"]')?.click();
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "instant" });
});
