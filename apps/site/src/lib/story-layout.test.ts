import { expect, test } from "vitest";
import {
  MIN_PINNED_HEIGHT,
  PHRASE_STAGGER,
  STEP_STILL_FRACTION,
  STORY_PROGRESS_SCALE,
  computeStoryFrame,
  scrollRatioToProgress,
  type PhraseFrame,
  type SlideFrame,
} from "./story-layout.ts";

const VIEWPORTS = [
  { width: 360, height: 800, label: "360x800" },
  { width: 768, height: 1024, label: "768x1024" },
  { width: 1440, height: 900, label: "1440x900" },
] as const;

const SHORT_WIDTHS = [240, 350, 195, 145, 120, 115, 220, 195, 120, 245] as const;
const LONG_WIDTHS = [380, 520, 310, 280, 220, 240, 360, 340, 250, 410] as const;
const PROGRESS_SAMPLES = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4] as const;
const REST_STEPS = [0, 1, 2, 3, 4] as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function rectsOverlap(a: Box, b: Box, tolerance = 1.5): boolean {
  return (
    a.x + tolerance < b.x + b.width &&
    a.x + a.width > b.x + tolerance &&
    a.y + tolerance < b.y + b.height &&
    a.y + a.height > b.y + tolerance
  );
}

function assertNoPairOverlap(items: readonly Box[], label: string) {
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (!a || !b) continue;
      expect(rectsOverlap(a, b), `${label} ${i} overlaps ${j}`).toBe(false);
    }
  }
}

function assertPhrasesInViewport(phrases: readonly PhraseFrame[], width: number, height: number, label: string) {
  const visible = phrases.filter((phrase) => phrase.opacity > 0.05);
  assertNoPairOverlap(visible, `${label} phrase`);
  for (const phrase of visible) {
    expect(phrase.x, `${label} p${phrase.index}:${phrase.half} left`).toBeGreaterThanOrEqual(-1);
    expect(phrase.y, `${label} p${phrase.index}:${phrase.half} top`).toBeGreaterThanOrEqual(-1);
    expect(phrase.x + phrase.width, `${label} p${phrase.index}:${phrase.half} right`).toBeLessThanOrEqual(
      width + 2,
    );
    expect(phrase.y + phrase.height, `${label} p${phrase.index}:${phrase.half} bottom`).toBeLessThanOrEqual(
      height + 2,
    );
  }
}

function assertHalvesInReadingOrder(phrases: readonly PhraseFrame[]) {
  for (let index = 0; index < 5; index += 1) {
    const first = phrases.find((p) => p.index === index && p.half === 0);
    const second = phrases.find((p) => p.index === index && p.half === 1);
    if (!first || !second || first.opacity <= 0.05 || second.opacity <= 0.05) continue;
    const sameLine = Math.abs(first.y - second.y) < Math.min(first.height, second.height) * 0.5;
    expect(sameLine ? second.x > first.x : second.y > first.y).toBe(true);
  }
}

function assertSlidesContainOwnedPhrases(slides: readonly SlideFrame[], phrases: readonly PhraseFrame[]) {
  assertNoPairOverlap(
    slides.filter((slide) => slide.opacity > 0.05),
    "slide",
  );
  for (const slide of slides) {
    expect(slide.opacity).toBe(1);
    const owned = phrases.filter((p) => p.index === slide.index);
    expect(owned).toHaveLength(2);
    for (const phrase of owned) {
      expect(phrase.x).toBeGreaterThanOrEqual(slide.x - 1);
      expect(phrase.y).toBeGreaterThanOrEqual(slide.y - 1);
      expect(phrase.x + phrase.width).toBeLessThanOrEqual(slide.x + slide.width + 2);
      expect(phrase.y + phrase.height).toBeLessThanOrEqual(slide.y + slide.height + 2);
    }
  }
}

function forEachViewportAndWidth(run: (vp: (typeof VIEWPORTS)[number], widths: readonly number[]) => void) {
  for (const vp of VIEWPORTS) {
    for (const widths of [SHORT_WIDTHS, LONG_WIDTHS]) {
      run(vp, widths);
    }
  }
}

test("exports spec constants and progress conversion", () => {
  expect(STORY_PROGRESS_SCALE).toBe(4.35);
  expect(STEP_STILL_FRACTION).toBe(0.28);
  expect(PHRASE_STAGGER).toBe(0.05);
  expect(MIN_PINNED_HEIGHT).toBe(600);
  expect(scrollRatioToProgress(0)).toBe(0);
  expect(scrollRatioToProgress(1)).toBe(STORY_PROGRESS_SCALE);
  expect(scrollRatioToProgress(-0.5)).toBe(0);
  expect(scrollRatioToProgress(2)).toBe(STORY_PROGRESS_SCALE);
});

test("falls back to still mode under 600px height or with reduced motion", () => {
  const short = computeStoryFrame({ width: 844, height: 390, phraseWidths: SHORT_WIDTHS, scrollProgress: 1.5 });
  const boundary = computeStoryFrame({
    width: 1440,
    height: 599,
    phraseWidths: SHORT_WIDTHS,
    scrollProgress: 1.5,
  });
  const reduced = computeStoryFrame({
    width: 1440,
    height: 900,
    phraseWidths: SHORT_WIDTHS,
    scrollProgress: 1.5,
    reducedMotion: true,
  });
  expect([short.mode, boundary.mode, reduced.mode]).toEqual(["still", "still", "still"]);
});

test("is deterministic across progress values scrolling down or up", () => {
  forEachViewportAndWidth((vp, widths) => {
    const sample = (scrollProgress: number) =>
      computeStoryFrame({ width: vp.width, height: vp.height, phraseWidths: widths, scrollProgress });
    const down = PROGRESS_SAMPLES.map(sample);
    const up = [...PROGRESS_SAMPLES].reverse().map(sample);
    expect([...up].reverse()).toEqual(down);
  });
});

test("keeps visible phrases non-overlapping, in reading order, and inside viewport at all 5 rest steps", () => {
  forEachViewportAndWidth((vp, widths) => {
    for (const step of REST_STEPS) {
      const frame = computeStoryFrame({
        width: vp.width,
        height: vp.height,
        phraseWidths: widths,
        scrollProgress: step,
      });
      expect(frame.mode).toBe("pinned");
      expect(frame.activeStep).toBe(step);
      assertPhrasesInViewport(frame.phrases, vp.width, vp.height, `${vp.label} step ${step}`);
      assertHalvesInReadingOrder(frame.phrases);
    }
  });
});

test("in Slides (progress 2), no two slides overlap and each phrase sits inside its own slide", () => {
  let checkedFrames = 0;
  forEachViewportAndWidth((vp, widths) => {
    const frame = computeStoryFrame({
      width: vp.width,
      height: vp.height,
      phraseWidths: widths,
      scrollProgress: 2,
    });
    assertSlidesContainOwnedPhrases(frame.slides, frame.phrases);
    checkedFrames += 1;
  });
  expect(checkedFrames).toBe(VIEWPORTS.length * 2);
});

test("fades AI tag out in Room (3) and reveals guest comment in Files (4)", () => {
  const at = (scrollProgress: number) =>
    computeStoryFrame({ width: 1440, height: 900, phraseWidths: SHORT_WIDTHS, scrollProgress });
  const [brief, room, files] = [at(0), at(3), at(4)];
  expect([brief.briefOpacity, brief.aiTagOpacity, brief.guestCommentOpacity]).toEqual([1, 1, 0]);
  expect([room.briefOpacity, room.aiTagOpacity, room.guestCommentOpacity]).toEqual([0, 0, 0]);
  expect([files.aiTagOpacity, files.guestCommentOpacity]).toEqual([1, 1]);
});
