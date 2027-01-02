import { fitBriefLayout } from "./story-layout-brief.ts";
import { DEFAULT_HALF_PAIRS } from "./story-layout-math.ts";
import {
  computeFilesRect,
  computeOutlineLayout,
  computeSlidesMosaic,
  type StageGeometry,
} from "./story-layout-slides.ts";

export function makeTestStageGeometry(isMobile: boolean): StageGeometry {
  const width = isMobile ? 360 : 1440;
  const height = isMobile ? 800 : 900;
  const pad = isMobile ? 18 : 32;
  const vp = { width, height, isMobile, pad };
  const brief = fitBriefLayout({
    width,
    height,
    isMobile,
    pad,
    halves: DEFAULT_HALF_PAIRS,
    introWidth: 560,
    outroWidth: 700,
  });
  return {
    vp,
    halves: DEFAULT_HALF_PAIRS,
    brief,
    outline: computeOutlineLayout(vp, DEFAULT_HALF_PAIRS),
    atSlides: computeSlidesMosaic(vp),
    filesRect: computeFilesRect(vp),
  };
}
