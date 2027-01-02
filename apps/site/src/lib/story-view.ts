/**
 * Thin DOM adapter connecting `[data-story]` markup to the pure `story-layout.ts` engine.
 * Holds no layout math constants of its own; upgrades `"still"` to `"pinned"` only when allowed.
 */

import {
  MIN_PINNED_HEIGHT,
  STORY_PROGRESS_SCALE,
  computeStoryFrame,
  scrollRatioToProgress,
} from "./story-layout.ts";
import { applyFrame, clearInlineStyles, collectStoryDom, measureWidth, type StoryDom } from "./story-view-dom.ts";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const COPY_UPDATED_EVENT = "site:copy-updated";

interface MeasuredElements {
  phraseWidths: number[];
  introWidth: number;
  outroWidth: number;
}

function scrollToStoryStep(story: HTMLElement, step: number, reducedMotion: boolean) {
  const behavior: ScrollBehavior = reducedMotion ? "instant" : "smooth";
  if (story.dataset["storyMode"] === "pinned") {
    if (step === 0) {
      window.scrollTo({ top: 0, behavior });
      return;
    }
    const span = Math.max(1, story.offsetHeight - window.innerHeight);
    const offsetRatio = step / STORY_PROGRESS_SCALE;
    const bump = (step === 4 ? 0.1 : 0.05) * (span / STORY_PROGRESS_SCALE);
    window.scrollTo({ top: story.offsetTop + offsetRatio * span + bump, behavior });
    return;
  }
  story.querySelector<HTMLElement>(`[data-still-step="${step}"]`)?.scrollIntoView({ behavior });
}

function measureStoryElements(dom: StoryDom): MeasuredElements {
  const phraseWidths: number[] = [];
  for (const [first, second] of dom.phraseNodes) {
    phraseWidths.push(measureWidth(first), measureWidth(second));
  }
  return {
    phraseWidths,
    introWidth: measureWidth(dom.introEl) || 560,
    outroWidth: measureWidth(dom.outroEl) || 700,
  };
}

function setStillLinksTabIndex(story: HTMLElement, tabIndex: number | null) {
  for (const link of story.querySelectorAll<HTMLAnchorElement>(".story-still-sections a[href]")) {
    if (tabIndex === null) link.removeAttribute("tabindex");
    else link.tabIndex = tabIndex;
  }
}

function resetStillMode(dom: StoryDom) {
  dom.story.dataset["storyMode"] = "still";
  clearInlineStyles(dom.story);
  setStillLinksTabIndex(dom.story, null);
  for (const button of dom.stepButtons) {
    button.removeAttribute("aria-current");
    button.style.removeProperty("--step-progress");
  }
}

function renderStoryProgress(dom: StoryDom, measured: MeasuredElements, reducedMotion: boolean) {
  const { story } = dom;
  if (story.dataset["storyMode"] !== "pinned") return;
  const span = Math.max(1, story.offsetHeight - window.innerHeight);
  const progress = scrollRatioToProgress((window.scrollY - story.offsetTop) / span);
  const frame = computeStoryFrame({
    width: window.innerWidth,
    height: window.innerHeight,
    phraseWidths: measured.phraseWidths,
    scrollProgress: progress,
    reducedMotion,
    introWidth: measured.introWidth,
    outroWidth: measured.outroWidth,
  });
  applyFrame(dom, frame, progress);
}

function createStoryRuntime(dom: StoryDom) {
  const { story } = dom;
  const motionPreset = story.dataset["motionPreset"] === "story" ? "story" : "still";
  const reducedMotionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  let measured: MeasuredElements = { phraseWidths: [], introWidth: 560, outroWidth: 700 };
  let rafId = 0;

  const canPin = () =>
    dom.stage !== null &&
    motionPreset === "story" &&
    !reducedMotionQuery.matches &&
    window.innerHeight >= MIN_PINNED_HEIGHT;

  const renderFrame = () => {
    rafId = 0;
    renderStoryProgress(dom, measured, reducedMotionQuery.matches);
  };

  const measureAndSync = () => {
    if (!canPin()) return resetStillMode(dom);
    story.dataset["storyMode"] = "pinned";
    setStillLinksTabIndex(story, -1);
    measured = measureStoryElements(dom);
    renderFrame();
  };

  return {
    reducedMotionQuery,
    measureAndSync,
    queueFrame: () => {
      if (rafId === 0) rafId = window.requestAnimationFrame(renderFrame);
    },
    cancelFrame: () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    },
  };
}

function waitForFonts(signal: AbortSignal, onReady: () => void) {
  void (async () => {
    try {
      await document.fonts?.ready;
      if (!signal.aborted) onReady();
    } catch (error) {
      reportError(error instanceof Error ? error : new Error("Font readiness check failed."));
    }
  })();
}

export function initStoryView(): () => void {
  const story = document.querySelector<HTMLElement>("[data-story]");
  if (!story) return () => {};

  const dom = collectStoryDom(story);
  const runtime = createStoryRuntime(dom);
  const controller = new AbortController();
  const { signal } = controller;

  const onStepClick = (event: Event) => {
    const target = event.currentTarget;
    if (!(target instanceof HTMLButtonElement)) return;
    const step = Number(target.dataset["storyStep"]);
    if (Number.isInteger(step) && step >= 0 && step <= 4) {
      scrollToStoryStep(story, step, runtime.reducedMotionQuery.matches);
    }
  };

  window.addEventListener("scroll", runtime.queueFrame, { passive: true, signal });
  window.addEventListener("resize", runtime.measureAndSync, { passive: true, signal });
  runtime.reducedMotionQuery.addEventListener("change", runtime.measureAndSync, { signal });
  document.addEventListener(COPY_UPDATED_EVENT, runtime.measureAndSync, { signal });
  for (const button of dom.stepButtons) button.addEventListener("click", onStepClick, { signal });

  runtime.measureAndSync();
  waitForFonts(signal, runtime.measureAndSync);

  return () => {
    controller.abort();
    runtime.cancelFrame();
  };
}
