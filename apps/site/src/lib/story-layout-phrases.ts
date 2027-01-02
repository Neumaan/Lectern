/**
 * Outline layout and phrase-half keyframe interpolation helpers for the homepage scroll story.
 */

import type { BriefLayout } from "./story-layout-brief.ts";
import {
  OUTLINE_GAP_EM,
  PHRASE_COUNT,
  PHRASE_STAGGER,
  STORY_BASE_FONT_SIZE,
  clamp,
  easeInOutCubic,
  fitPhraseInRect,
  mix,
  widthAtSize,
  type HalfPair,
  type PhraseKey,
  type Rect,
  type StoryMode,
} from "./story-layout-math.ts";

interface OutlineRowGeometry {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly labelX: number;
  readonly labelY: number;
}

export interface OutlineLayout {
  readonly outlineLeft: number;
  readonly outlineTop: number;
  readonly outlineRowHeight: number;
  readonly outlineFontSize: number;
  readonly numReserve: number;
  readonly outlineRows: readonly OutlineRowGeometry[];
}

export interface ViewportContext {
  readonly width: number;
  readonly height: number;
  readonly isMobile: boolean;
  readonly pad: number;
}

export interface SegmentState {
  readonly mode: StoryMode;
  readonly seg: number;
  readonly hold: number;
  readonly eased: number;
  readonly pos: number;
}

export interface InterpolatedPhrase {
  readonly index: number;
  readonly half: 0 | 1;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly opacity: number;
}

export interface StageGeometry {
  readonly vp: ViewportContext;
  readonly halves: readonly HalfPair[];
  readonly brief: BriefLayout;
  readonly outline: OutlineLayout;
  readonly atSlides: readonly Rect[];
  readonly filesRect: Rect;
}

function outlineMetrics(vp: ViewportContext): {
  left: number;
  numReserve: number;
  aiTagReserve: number;
  rowHeight: number;
  fontCap: number;
  rowFontFactor: number;
  topBase: number;
} {
  if (vp.isMobile) {
    const rawH = (vp.height - Math.max(240, vp.height * 0.36) - vp.pad) / PHRASE_COUNT;
    const rowHeight = Math.max(48, Math.min(92, rawH));
    return {
      left: vp.pad,
      numReserve: 28,
      aiTagReserve: 0,
      rowHeight,
      fontCap: 22,
      rowFontFactor: 0.34,
      topBase: Math.max(220, vp.height - vp.pad - rowHeight * PHRASE_COUNT),
    };
  }
  const rowHeight = Math.max(48, Math.min(96, (vp.height - 160) / PHRASE_COUNT));
  return {
    left: vp.width * 0.38,
    numReserve: 44,
    aiTagReserve: 180,
    rowHeight,
    fontCap: 44,
    rowFontFactor: 0.52,
    topBase: Math.max(96, (vp.height - rowHeight * PHRASE_COUNT) / 2 + 24),
  };
}

export function computeOutlineLayout(vp: ViewportContext, halves: readonly HalfPair[]): OutlineLayout {
  const m = outlineMetrics(vp);
  const maxCombinedEm = Math.max(...halves.map(([w0, w1]) => (w0 + w1) / STORY_BASE_FONT_SIZE + OUTLINE_GAP_EM));
  const availableW = Math.max(80, vp.width - m.left - vp.pad - m.numReserve - m.aiTagReserve);
  const outlineFontSize = Math.max(
    11,
    Math.min(m.fontCap, m.rowHeight * m.rowFontFactor, availableW / maxCombinedEm),
  );
  const labelX = vp.isMobile ? m.left + m.numReserve : vp.width - vp.pad - 150;
  const labelOffset = vp.isMobile ? m.rowHeight * 0.56 : m.rowHeight / 2 - 14;

  const outlineRows = halves.map((_, index) => {
    const rowY = m.topBase + index * m.rowHeight;
    return { index, x: m.left, y: rowY, height: m.rowHeight, labelX, labelY: rowY + labelOffset };
  });

  return {
    outlineLeft: m.left,
    outlineTop: m.topBase,
    outlineRowHeight: m.rowHeight,
    outlineFontSize,
    numReserve: m.numReserve,
    outlineRows,
  };
}

function outlineLineY(outline: OutlineLayout, index: number, isMobile: boolean): number {
  const base = outline.outlineTop + index * outline.outlineRowHeight;
  const delta = isMobile
    ? Math.max(8, (outline.outlineRowHeight * 0.52 - outline.outlineFontSize) / 2)
    : (outline.outlineRowHeight - outline.outlineFontSize) / 2;
  return base + delta;
}

function outlinePhraseKey(geo: StageGeometry, index: number, half: 0 | 1, pair: HalfPair): PhraseKey {
  const { outline, vp } = geo;
  const dx =
    half === 1 ? widthAtSize(pair[0], outline.outlineFontSize) + outline.outlineFontSize * OUTLINE_GAP_EM : 0;
  return {
    x: outline.outlineLeft + outline.numReserve + dx,
    y: outlineLineY(outline, index, vp.isMobile),
    size: outline.outlineFontSize,
    opacity: 1,
  };
}

function roomPhraseKey(vp: ViewportContext, pair: HalfPair, half: 0 | 1): PhraseKey {
  const roomW = vp.width * (vp.isMobile ? 0.86 : 0.68);
  const roomFont = Math.max(
    14,
    Math.min((roomW * STORY_BASE_FONT_SIZE) / Math.max(pair[0], pair[1], 1), vp.height * 0.24),
  );
  const roomTop = vp.height * (vp.isMobile ? 0.17 : 0.14);
  const roomLeft = vp.isMobile ? vp.pad : vp.width * 0.045;
  return { x: roomLeft, y: roomTop + half * roomFont * 1.08, size: roomFont, opacity: 1 };
}

export function phraseKeysForHalf(
  geo: StageGeometry,
  index: number,
  half: 0 | 1,
): readonly [PhraseKey, PhraseKey, PhraseKey, PhraseKey, PhraseKey] {
  const pair: HalfPair = geo.halves[index] ?? [200, 200];
  const slideRect = geo.atSlides[index] ?? geo.filesRect;
  const slideFit = fitPhraseInRect(slideRect, pair[0], pair[1]);
  const fileFit = fitPhraseInRect(geo.filesRect, pair[0], pair[1]);
  const briefPos = geo.brief.briefFlow.positions[index * 2 + half] ?? [0, 0];
  const slideKey: PhraseKey = {
    x: slideRect.x + slideRect.width * 0.06,
    y: slideRect.y + slideRect.height * 0.12 + half * slideFit.lineStep,
    size: slideFit.fontSize,
    opacity: 1,
  };
  return [
    {
      x: geo.vp.pad + geo.brief.innerPad + briefPos[0],
      y: geo.brief.paperTop + geo.brief.innerPad + briefPos[1],
      size: geo.brief.briefFontSize,
      opacity: 1,
    },
    outlinePhraseKey(geo, index, half, pair),
    slideKey,
    index === 2 ? roomPhraseKey(geo.vp, pair, half) : { ...slideKey, opacity: 0 },
    {
      x: geo.filesRect.x + geo.filesRect.width * 0.06,
      y: geo.filesRect.y + geo.filesRect.height * 0.12 + half * fileFit.lineStep,
      size: fileFit.fontSize,
      opacity: index === 2 ? 1 : 0,
    },
  ];
}

function transitionAxes(
  state: SegmentState,
  index: number,
  isSplit: boolean,
): { tx: number; ty: number; tt: number } {
  const tt =
    state.mode === "still" ? state.eased : easeInOutCubic(clamp(state.hold * 1.25 - index * PHRASE_STAGGER));
  if (state.seg > 0 || state.mode === "still") return { tx: tt, ty: tt, tt };
  const early = easeInOutCubic(clamp((state.hold - 0.1) * 2.2));
  const late = easeInOutCubic(clamp((state.hold - 0.45) * 1.9));
  return isSplit ? { tx: early, ty: late, tt } : { tx: late, ty: early, tt };
}

function interpolateHalf(geo: StageGeometry, state: SegmentState, index: number, half: 0 | 1): InterpolatedPhrase {
  const keys = phraseKeysForHalf(geo, index, half);
  const from = keys[Math.min(state.seg, keys.length - 1)] ?? keys[0];
  const to = keys[Math.min(state.seg + 1, keys.length - 1)] ?? keys[0];
  const { tx, ty, tt } = transitionAxes(state, index, geo.brief.briefFlow.isSplit);
  const fadeRate = state.seg > 0 ? tt * 2.2 : state.hold * 7;
  const toOpacity = from.opacity > to.opacity ? clamp(fadeRate) : tt;
  const pair = geo.halves[index] ?? [200, 200];
  const size = mix(from.size, to.size, tx);
  return {
    index,
    half,
    x: mix(from.x, to.x, tx),
    y: mix(from.y, to.y, ty),
    width: widthAtSize(pair[half], size),
    height: size,
    scale: size / STORY_BASE_FONT_SIZE,
    opacity: mix(from.opacity, to.opacity, toOpacity),
  };
}

export function interpolatePhrases(geo: StageGeometry, state: SegmentState): InterpolatedPhrase[] {
  const phrases: InterpolatedPhrase[] = [];
  for (let index = 0; index < PHRASE_COUNT; index += 1) {
    phrases.push(interpolateHalf(geo, state, index, 0), interpolateHalf(geo, state, index, 1));
  }
  return phrases;
}
