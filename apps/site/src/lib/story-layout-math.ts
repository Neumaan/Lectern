/**
 * Shared constants, types, and pure math helpers for the homepage scroll-story layout engine.
 */

export const STORY_PROGRESS_SCALE = 4.35;
export const STEP_STILL_FRACTION = 0.28;
export const PHRASE_STAGGER = 0.05;
export const MIN_PINNED_HEIGHT = 600;
export const STORY_BASE_FONT_SIZE = 40;
export const PHRASE_COUNT = 5;

export const SLIDE_REF_WIDTH = 320;
export const SPACE_EM = 0.21;
export const OUTLINE_GAP_EM = 0.25;
export const ASPECT_RATIO = 9 / 16;

export type StoryStep = 0 | 1 | 2 | 3 | 4;
export type StoryMode = "pinned" | "still";
export type HalfPair = readonly [number, number];

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PhraseKey {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly opacity: number;
}

export interface SlideKey {
  readonly rect: Rect;
  readonly opacity: number;
}

export const DEFAULT_HALF_PAIRS: readonly HalfPair[] = [
  [275, 405],
  [225, 165],
  [135, 130],
  [255, 225],
  [135, 285],
];

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

export function mix(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

const STORY_STEPS: readonly StoryStep[] = [0, 1, 2, 3, 4];

export function toStoryStep(value: number): StoryStep {
  const rounded = Math.round(clamp(value, 0, 4));
  return STORY_STEPS[rounded] ?? 4;
}

/** Converts normalized scroll ratio `[0, 1]` through the story container into story progress. */
export function scrollRatioToProgress(ratio: number): number {
  return clamp(ratio, 0, 1) * STORY_PROGRESS_SCALE;
}

export function normalizeHalfWidths(phraseWidths: readonly number[]): readonly HalfPair[] {
  if (phraseWidths.length >= PHRASE_COUNT * 2) {
    return Array.from({ length: PHRASE_COUNT }, (_, idx) => {
      const first = Math.max(1, phraseWidths[idx * 2] ?? DEFAULT_HALF_PAIRS[idx]?.[0] ?? 200);
      const second = Math.max(1, phraseWidths[idx * 2 + 1] ?? DEFAULT_HALF_PAIRS[idx]?.[1] ?? 200);
      return [first, second] as const;
    });
  }
  if (phraseWidths.length === PHRASE_COUNT) {
    return Array.from({ length: PHRASE_COUNT }, (_, idx) => {
      const total = Math.max(2, phraseWidths[idx] ?? 400);
      return [total * 0.45, total * 0.55] as const;
    });
  }
  return DEFAULT_HALF_PAIRS;
}

export function widthAtSize(baseWidth: number, fontSize: number): number {
  return (baseWidth / STORY_BASE_FONT_SIZE) * fontSize;
}

export function fitPhraseInRect(
  rect: Rect,
  w0: number,
  w1: number,
  maxFraction = 0.094,
): { readonly fontSize: number; readonly lineStep: number } {
  const maxHalfBase = Math.max(w0, w1, 1);
  const widthCap = (0.86 * rect.width * STORY_BASE_FONT_SIZE) / maxHalfBase;
  const heightCap = (0.76 * rect.height) / 2.15;
  const natural = rect.width * maxFraction;
  const fontSize = Math.max(6, Math.min(natural, widthCap, heightCap));
  return { fontSize, lineStep: fontSize * 1.08 };
}

export function stepNearOpacity(pos: number, step: number, radius = 0.32): number {
  return clamp((radius - Math.abs(pos - step)) / radius + 0.12);
}
