/**
 * Brief paragraph flow and box sizing helpers for step 0 of the homepage scroll story.
 */

import { SPACE_EM, widthAtSize, type HalfPair } from "./story-layout-math.ts";

export interface BriefFlowOptions {
  readonly halves: readonly HalfPair[];
  readonly introWidth: number;
  readonly outroWidth: number;
  readonly maxLineWidth: number;
  readonly fontSize: number;
}

export interface BriefFlowResult {
  readonly positions: readonly HalfPair[];
  readonly totalHeight: number;
  readonly isSplit: boolean;
}

interface FlowCursor {
  x: number;
  y: number;
  readonly lineHeight: number;
  readonly space: number;
  readonly maxLineWidth: number;
}

function advanceCursor(cursor: FlowCursor, width: number, pairWidth: number): HalfPair {
  const needed = pairWidth > cursor.maxLineWidth ? width : pairWidth;
  if (cursor.x > 0 && cursor.x + needed > cursor.maxLineWidth) {
    cursor.x = 0;
    cursor.y += cursor.lineHeight;
  }
  const placed: HalfPair = [cursor.x, cursor.y];
  cursor.x += width + cursor.space;
  return placed;
}

function seedIntroCursor(cursor: FlowCursor, introWidth: number, fontSize: number): void {
  const introW = widthAtSize(introWidth, fontSize);
  if (introW > cursor.maxLineWidth) {
    const lines = Math.ceil(introW / Math.max(1, cursor.maxLineWidth));
    cursor.y += (lines - 1) * cursor.lineHeight;
    cursor.x = (introW % Math.max(1, cursor.maxLineWidth)) + cursor.space;
    return;
  }
  cursor.x = introW + cursor.space;
}

/** Flows intro text, paired phrases, and outro text into a rectangular brief box. */
export function computeBriefFlow(options: BriefFlowOptions): BriefFlowResult {
  const { halves, introWidth, outroWidth, maxLineWidth, fontSize } = options;
  const cursor: FlowCursor = {
    x: 0,
    y: 0,
    lineHeight: fontSize * 1.24,
    space: fontSize * SPACE_EM,
    maxLineWidth,
  };
  seedIntroCursor(cursor, introWidth, fontSize);

  const positions: HalfPair[] = [];
  let isSplit = false;

  for (const [w0, w1] of halves) {
    const width0 = widthAtSize(w0, fontSize);
    const width1 = widthAtSize(w1, fontSize) + fontSize * 0.22;
    const pos0 = advanceCursor(cursor, width0, width0 + cursor.space + width1);
    const pos1 = advanceCursor(cursor, width1, width1);
    if (pos1[1] !== pos0[1]) isSplit = true;
    positions.push(pos0, pos1);
  }

  const outroW = widthAtSize(outroWidth, fontSize);
  const outroLines = Math.max(1, Math.ceil((cursor.x + outroW) / Math.max(1, maxLineWidth)));
  return { positions, totalHeight: cursor.y + outroLines * cursor.lineHeight, isSplit };
}

export interface FitBriefOptions {
  readonly width: number;
  readonly height: number;
  readonly isMobile: boolean;
  readonly pad: number;
  readonly halves: readonly HalfPair[];
  readonly introWidth: number;
  readonly outroWidth: number;
}

export interface BriefLayout {
  readonly top0: number;
  readonly paperTop: number;
  readonly paperWidth: number;
  readonly paperHeight: number;
  readonly innerPad: number;
  readonly briefFontSize: number;
  readonly briefFlow: BriefFlowResult;
}

function halfTooWide(halves: readonly HalfPair[], fontSize: number, maxLineWidth: number): boolean {
  return halves.some(
    ([w0, w1]) => widthAtSize(w0, fontSize) > maxLineWidth || widthAtSize(w1, fontSize) > maxLineWidth,
  );
}

function paperBounds(width: number, height: number, isMobile: boolean, pad: number) {
  const top0 = isMobile ? 84 : Math.max(96, height * 0.13);
  const heroH = isMobile ? Math.min(160, width * 0.3) : Math.min(260, width * 0.17);
  const paperTop = top0 + heroH + (isMobile ? 24 : Math.min(48, height * 0.045));
  const paperWidth = Math.max(120, width - pad * 2);
  const paperHeight = Math.max(180, height - paperTop - (isMobile ? 28 : 44));
  const innerPad = isMobile ? 16 : 28;
  const maxLineWidth = Math.max(80, paperWidth - innerPad * 2);
  const maxTextHeight = paperHeight - innerPad - (isMobile ? 72 : 82);
  return { top0, paperTop, paperWidth, paperHeight, innerPad, maxLineWidth, maxTextHeight };
}

/** Computes brief box geometry and largest fitting font size for the current viewport. */
export function fitBriefLayout(options: FitBriefOptions): BriefLayout {
  const { width, height, isMobile, pad, halves, introWidth, outroWidth } = options;
  const { top0, paperTop, paperWidth, paperHeight, innerPad, maxLineWidth, maxTextHeight } = paperBounds(
    width,
    height,
    isMobile,
    pad,
  );

  let briefFontSize = isMobile ? 30 : 62;
  let briefFlow = computeBriefFlow({ halves, introWidth, outroWidth, maxLineWidth, fontSize: briefFontSize });
  while (briefFontSize > 14) {
    if (!halfTooWide(halves, briefFontSize, maxLineWidth) && briefFlow.totalHeight <= maxTextHeight) break;
    briefFontSize -= 1;
    briefFlow = computeBriefFlow({ halves, introWidth, outroWidth, maxLineWidth, fontSize: briefFontSize });
  }

  return { top0, paperTop, paperWidth, paperHeight, innerPad, briefFontSize, briefFlow };
}
