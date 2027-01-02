import { expect, test } from "vitest";
import {
  DEFAULT_HALF_PAIRS,
  STORY_BASE_FONT_SIZE,
  STORY_PROGRESS_SCALE,
  clamp,
  easeInOutCubic,
  fitPhraseInRect,
  mix,
  normalizeHalfWidths,
  scrollRatioToProgress,
  stepNearOpacity,
  toStoryStep,
  widthAtSize,
} from "./story-layout-math.ts";

test("clamps, interpolates, eases, and converts scroll ratios", () => {
  expect(clamp(-2)).toBe(0);
  expect(clamp(5)).toBe(1);
  expect(mix(10, 20, 0.25)).toBe(12.5);
  expect(easeInOutCubic(0)).toBe(0);
  expect(easeInOutCubic(0.5)).toBe(0.5);
  expect(easeInOutCubic(1)).toBe(1);
  expect(toStoryStep(-1)).toBe(0);
  expect(toStoryStep(2.4)).toBe(2);
  expect(toStoryStep(9)).toBe(4);
  expect(scrollRatioToProgress(1)).toBe(STORY_PROGRESS_SCALE);
});

test("normalizes 10-value, 5-value, and fallback phrase width arrays", () => {
  expect(normalizeHalfWidths([])).toEqual(DEFAULT_HALF_PAIRS);
  const expected: readonly (readonly [number, number])[] = [
    [45, 55],
    [90, 110],
    [135, 165],
    [180, 220],
    [225, 275],
  ];
  const five = normalizeHalfWidths([100, 200, 300, 400, 500]);
  expect(five).toHaveLength(expected.length);
  for (const [index, [first, second]] of expected.entries()) {
    expect(five[index]?.[0]).toBeCloseTo(first);
    expect(five[index]?.[1]).toBeCloseTo(second);
  }
  const ten = normalizeHalfWidths([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  expect(ten[0]).toEqual([10, 20]);
  expect(ten[4]).toEqual([90, 100]);
});

test("scales font widths, fits phrases in rects, and fades near steps", () => {
  expect(widthAtSize(200, STORY_BASE_FONT_SIZE)).toBe(200);
  expect(widthAtSize(200, STORY_BASE_FONT_SIZE / 2)).toBe(100);
  const fit = fitPhraseInRect({ x: 0, y: 0, width: 320, height: 180 }, 200, 250);
  expect(fit.fontSize).toBeGreaterThanOrEqual(6);
  expect(fit.lineStep).toBeCloseTo(fit.fontSize * 1.08);
  expect(stepNearOpacity(2, 2)).toBe(1);
  expect(stepNearOpacity(0, 2)).toBe(0);
});
