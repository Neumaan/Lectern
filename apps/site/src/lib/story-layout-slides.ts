/**
 * Slide mosaic, files stack, and slide keyframe interpolation helpers for the homepage scroll story.
 */

import {
  ASPECT_RATIO,
  PHRASE_STAGGER,
  SLIDE_REF_WIDTH,
  clamp,
  easeInOutCubic,
  mix,
  type Rect,
  type SlideKey,
} from "./story-layout-math.ts";
import {
  computeOutlineLayout,
  interpolatePhrases,
  type OutlineLayout,
  type SegmentState,
  type StageGeometry,
  type ViewportContext,
} from "./story-layout-phrases.ts";

export { computeOutlineLayout, interpolatePhrases, type SegmentState, type StageGeometry };

export interface InterpolatedSlide {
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

const STACK_OFFSETS = [16, 32, 0, 48, 64] as const;
const DESKTOP_GAP = 16;

function computeMobileMosaic(vp: ViewportContext): readonly Rect[] {
  const gap = 10;
  const availableW = Math.max(120, vp.width - vp.pad * 2);
  const topSpace = Math.max(210, vp.height * 0.32);
  const availableH = Math.max(180, vp.height - topSpace - vp.pad);
  const totalW = Math.min(availableW, (availableH - gap * 2) / (ASPECT_RATIO * 2));
  const startX = vp.pad + (availableW - totalW) / 2;
  const bigSlide: Rect = { x: startX, y: topSpace, width: totalW, height: totalW * ASPECT_RATIO };
  const halfW = (totalW - gap) / 2;
  const halfH = halfW * ASPECT_RATIO;
  const smalls = [0, 1, 2, 3].map((i) => ({
    x: startX + (i % 2) * (halfW + gap),
    y: bigSlide.y + bigSlide.height + gap + Math.floor(i / 2) * (halfH + gap),
    width: halfW,
    height: halfH,
  }));
  return [smalls[0] ?? bigSlide, smalls[1] ?? bigSlide, bigSlide, smalls[2] ?? bigSlide, smalls[3] ?? bigSlide];
}

function computeDesktopMosaic(vp: ViewportContext): readonly Rect[] {
  const availableW = Math.max(120, vp.width - vp.width * 0.36 - vp.pad);
  const a0 = (availableW - DESKTOP_GAP * 0.11) / 1.5;
  const tall0 = ((availableW - DESKTOP_GAP) / 2 + a0) * ASPECT_RATIO + DESKTOP_GAP;
  const totalW = availableW * Math.min(1, Math.max(200, vp.height - 160) / tall0);
  const a = (totalW - DESKTOP_GAP * 0.11) / 1.5;
  const b = totalW - DESKTOP_GAP - a;
  const half = (totalW - DESKTOP_GAP) / 2;
  const x0 = vp.width - vp.pad - totalW;
  const y0 = Math.max(92, (vp.height - ((half + a) * ASPECT_RATIO + DESKTOP_GAP)) / 2 + 16);
  const y1 = y0 + half * ASPECT_RATIO + DESKTOP_GAP;
  return [
    { x: x0, y: y0, width: half, height: half * ASPECT_RATIO },
    { x: x0 + half + DESKTOP_GAP, y: y0, width: half, height: half * ASPECT_RATIO },
    { x: x0, y: y1, width: a, height: a * ASPECT_RATIO },
    { x: x0 + a + DESKTOP_GAP, y: y1, width: b, height: b * ASPECT_RATIO },
    { x: x0 + a + DESKTOP_GAP, y: y1 + b * ASPECT_RATIO + DESKTOP_GAP, width: b, height: b * ASPECT_RATIO },
  ];
}

export function computeSlidesMosaic(vp: ViewportContext): readonly Rect[] {
  return vp.isMobile ? computeMobileMosaic(vp) : computeDesktopMosaic(vp);
}

export function computeFilesRect(vp: ViewportContext): Rect {
  const fileMaxW = vp.isMobile
    ? vp.width - vp.pad * 2
    : Math.min(vp.width * 0.46, (vp.height - 160) / ASPECT_RATIO);
  return {
    x: vp.pad,
    y: vp.isMobile ? 104 : Math.max(96, (vp.height - fileMaxW * ASPECT_RATIO) / 2 + 10),
    width: fileMaxW,
    height: fileMaxW * ASPECT_RATIO,
  };
}

interface SlideKeyOptions {
  readonly index: number;
  readonly vp: ViewportContext;
  readonly outline: OutlineLayout;
  readonly atSlides: readonly Rect[];
  readonly filesRect: Rect;
}

function roomSlideRect(index: number, target: Rect, vp: ViewportContext): Rect {
  if (index === 2) return { x: 0, y: 0, width: vp.width, height: vp.height };
  const dx = index % 2 === 1 ? vp.width * 0.6 : -vp.width * 0.3;
  const dy = index < 2 ? -vp.height * 0.8 : vp.height * 0.8;
  return { x: target.x + dx, y: target.y + dy, width: target.width * 1.5, height: target.height * 1.5 };
}

function fileSlideRect(index: number, filesRect: Rect, isMobile: boolean): Rect {
  if (index === 2) return filesRect;
  const offset = (STACK_OFFSETS[index] ?? 0) * (isMobile ? 0.2 : 0.45);
  return {
    x: filesRect.x + offset,
    y: Math.max(8, filesRect.y - offset),
    width: filesRect.width,
    height: filesRect.height,
  };
}

export function slideKeysFor(
  options: SlideKeyOptions,
): readonly [SlideKey, SlideKey, SlideKey, SlideKey, SlideKey] {
  const { index, vp, outline, atSlides, filesRect } = options;
  const target = atSlides[index] ?? filesRect;
  const rowY = outline.outlineTop + index * outline.outlineRowHeight;
  const outlineRect: Rect = {
    x: outline.outlineLeft,
    y: rowY,
    width: outline.outlineRowHeight,
    height: outline.outlineRowHeight,
  };
  const briefRect: Rect = {
    x: Math.min(vp.width - 10, outline.outlineLeft + 160),
    y: rowY,
    width: outline.outlineRowHeight * 1.4,
    height: outline.outlineRowHeight * 0.8,
  };
  const heroOpacity = index === 2 ? 1 : 0;
  const fileOpacity = index === 2 ? 1 : 0.9;
  return [
    { rect: briefRect, opacity: 0 },
    { rect: outlineRect, opacity: 0 },
    { rect: target, opacity: 1 },
    { rect: roomSlideRect(index, target, vp), opacity: heroOpacity },
    { rect: fileSlideRect(index, filesRect, vp.isMobile), opacity: fileOpacity },
  ];
}

export function interpolateSlides(geo: StageGeometry, state: SegmentState): InterpolatedSlide[] {
  return geo.halves.map((_, index) => {
    const keys = slideKeysFor({
      index,
      vp: geo.vp,
      outline: geo.outline,
      atSlides: geo.atSlides,
      filesRect: geo.filesRect,
    });
    const from = keys[Math.min(state.seg, keys.length - 1)] ?? keys[0];
    const to = keys[Math.min(state.seg + 1, keys.length - 1)] ?? keys[0];
    const tt =
      state.mode === "still" ? state.eased : easeInOutCubic(clamp(state.hold * 1.25 - index * PHRASE_STAGGER));
    const rectW = mix(from.rect.width, to.rect.width, tt);
    const rectH = mix(from.rect.height, to.rect.height, tt);
    return {
      index,
      x: mix(from.rect.x, to.rect.x, tt),
      y: mix(from.rect.y, to.rect.y, tt),
      width: rectW,
      height: rectH,
      scale: rectW / SLIDE_REF_WIDTH,
      opacity: mix(from.opacity, to.opacity, clamp(tt * 1.6 - 0.3)),
      borderRadius: index === 2 ? 8 * clamp(Math.abs(state.pos - 3) * 3) : 8,
      zIndex: index === 2 ? 6 : 5 - index * (state.pos > 3 ? 1 : 0),
    };
  });
}
