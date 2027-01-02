/**
 * Pure, DOM-free layout engine for the homepage scroll story.
 * Computes deterministic frame coordinates for every phrase half and slide card.
 */

import { fitBriefLayout } from "./story-layout-brief.ts";
import {
  MIN_PINNED_HEIGHT,
  PHRASE_STAGGER,
  STEP_STILL_FRACTION,
  STORY_BASE_FONT_SIZE,
  STORY_PROGRESS_SCALE,
  clamp,
  easeInOutCubic,
  normalizeHalfWidths,
  scrollRatioToProgress,
  stepNearOpacity,
  toStoryStep,
  type StoryMode,
  type StoryStep,
} from "./story-layout-math.ts";
import {
  computeFilesRect,
  computeOutlineLayout,
  computeSlidesMosaic,
  interpolatePhrases,
  interpolateSlides,
  type SegmentState,
  type StageGeometry,
} from "./story-layout-slides.ts";

export {
  MIN_PINNED_HEIGHT,
  PHRASE_STAGGER,
  STEP_STILL_FRACTION,
  STORY_BASE_FONT_SIZE,
  STORY_PROGRESS_SCALE,
  scrollRatioToProgress,
};

export interface StoryLayoutInput {
  readonly width: number;
  readonly height: number;
  /**
   * Measured widths (in px) at `STORY_BASE_FONT_SIZE` (40px).
   * Expected order: 10 values `[p0h0, p0h1, p1h0, p1h1, ..., p4h0, p4h1]`.
   * If 5 combined widths are passed, each is split proportionally (45% / 55%).
   */
  readonly phraseWidths: readonly number[];
  /** Scroll progress in `[0, STORY_PROGRESS_SCALE]`: 0 Brief, 1 Outline, 2 Slides, 3 Room, 4 Files. */
  readonly scrollProgress: number;
  readonly reducedMotion?: boolean;
  /** Optional measured width of intro text at 40px for accurate brief wrapping. */
  readonly introWidth?: number;
  /** Optional measured width of outro text at 40px for accurate brief wrapping. */
  readonly outroWidth?: number;
}

export interface PhraseFrame {
  readonly index: number;
  readonly half: 0 | 1;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly opacity: number;
}

export interface SlideFrame {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly opacity: number;
  readonly borderRadius: number;
  readonly zIndex: number;
}

interface RectFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly opacity: number;
}

interface OutlineRowFrame {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly labelX: number;
  readonly labelY: number;
}

export interface StoryFrame {
  readonly mode: StoryMode;
  readonly activeStep: StoryStep;
  readonly phrases: readonly PhraseFrame[];
  readonly slides: readonly SlideFrame[];
  readonly briefOpacity: number;
  readonly outlineOpacity: number;
  readonly guestCommentOpacity: number;
  readonly guestComment: {
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly opacity: number;
  };
  readonly aiTagOpacity: number;
  readonly isSplitInBrief: boolean;
  readonly paper: RectFrame;
  readonly outlineRows: readonly OutlineRowFrame[];
  readonly stepOpacities: readonly [number, number, number, number, number];
  readonly captionTops: readonly [number, number, number, number, number];
}

function buildSegmentState(scrollProgress: number, mode: StoryMode): SegmentState {
  const progress = clamp(scrollProgress, 0, STORY_PROGRESS_SCALE);
  const seg = Math.min(3, Math.floor(progress));
  const raw = Math.min(1, progress - seg);
  const hold = clamp((raw - STEP_STILL_FRACTION) / (1 - STEP_STILL_FRACTION));
  const eased = mode === "still" ? Math.round(hold) : easeInOutCubic(hold);
  return { mode, seg, hold, eased, pos: Math.min(4, seg + eased) };
}

function buildStepOpacities(state: SegmentState): readonly [number, number, number, number, number] {
  return [
    state.seg === 0 ? clamp(1 - state.hold * 7) : 0,
    state.seg === 0 ? clamp(state.hold * 6 - 5) : stepNearOpacity(state.pos, 1),
    stepNearOpacity(state.pos, 2),
    stepNearOpacity(state.pos, 3),
    stepNearOpacity(state.pos, 4),
  ];
}

function buildCaptionTops(geo: StageGeometry): readonly [number, number, number, number, number] {
  const { vp, brief, filesRect } = geo;
  return [
    brief.top0,
    vp.isMobile ? 84 : vp.height * 0.28,
    vp.isMobile ? 84 : vp.height * 0.28,
    vp.height * 0.72,
    vp.isMobile ? filesRect.y + filesRect.height + 24 : vp.height * 0.2,
  ];
}

function buildStageGeometry(input: StoryLayoutInput, width: number, height: number): StageGeometry {
  const isMobile = width <= 860;
  const vp = { width, height, isMobile, pad: isMobile ? 18 : 32 };
  const halves = normalizeHalfWidths(input.phraseWidths);
  const brief = fitBriefLayout({
    width,
    height,
    isMobile,
    pad: vp.pad,
    halves,
    introWidth: input.introWidth ?? 560,
    outroWidth: input.outroWidth ?? 700,
  });
  return {
    vp,
    halves,
    brief,
    outline: computeOutlineLayout(vp, halves),
    atSlides: computeSlidesMosaic(vp),
    filesRect: computeFilesRect(vp),
  };
}

/**
 * Computes a deterministic layout frame for the scroll story.
 * Returns `mode: "still"` when `reducedMotion` is true or `height < MIN_PINNED_HEIGHT`.
 */
export function computeStoryFrame(input: StoryLayoutInput): StoryFrame {
  const width = Math.max(1, input.width);
  const height = Math.max(1, input.height);
  const mode: StoryMode = input.reducedMotion === true || height < MIN_PINNED_HEIGHT ? "still" : "pinned";
  const state = buildSegmentState(input.scrollProgress, mode);
  const geo = buildStageGeometry(input, width, height);
  const briefOpacity = state.seg > 0 ? 0 : clamp(1 - state.hold * 4);
  const guestCommentOpacity = clamp((state.pos - 3.8) * 6);
  const { vp, brief, filesRect } = geo;

  return {
    mode,
    activeStep: toStoryStep(state.pos),
    phrases: interpolatePhrases(geo, state),
    slides: interpolateSlides(geo, state),
    briefOpacity,
    outlineOpacity: stepNearOpacity(state.pos, 1, 0.4),
    guestCommentOpacity,
    guestComment: {
      x: filesRect.x + filesRect.width * (vp.isMobile ? 0.14 : 0.48),
      y: filesRect.y + filesRect.height * 0.56,
      scale: guestCommentOpacity,
      opacity: guestCommentOpacity,
    },
    aiTagOpacity: clamp(Math.abs(state.pos - 3) * 3),
    isSplitInBrief: brief.briefFlow.isSplit,
    paper: {
      x: vp.pad,
      y: brief.paperTop,
      width: brief.paperWidth,
      height: brief.paperHeight,
      opacity: briefOpacity,
    },
    outlineRows: geo.outline.outlineRows,
    stepOpacities: buildStepOpacities(state),
    captionTops: buildCaptionTops(geo),
  };
}
