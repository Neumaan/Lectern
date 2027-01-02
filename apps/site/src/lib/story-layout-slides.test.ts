import { describe, expect, test } from "vitest";
import { interpolatePhrases, interpolateSlides, slideKeysFor } from "./story-layout-slides.ts";
import { makeTestStageGeometry } from "./story-layout-test-fixture.ts";

describe("story-layout-slides", () => {
  test("builds 5 outline rows, 5 mosaic slides, and 5 slide keyframes", () => {
    const geo = makeTestStageGeometry(false);
    expect(geo.outline.outlineRows).toHaveLength(5);
    expect(geo.atSlides).toHaveLength(5);
    expect(geo.filesRect.width).toBeGreaterThan(0);
    const keys = slideKeysFor({
      index: 2,
      vp: geo.vp,
      outline: geo.outline,
      atSlides: geo.atSlides,
      filesRect: geo.filesRect,
    });
    expect(keys).toHaveLength(5);
    expect(keys[2].opacity).toBe(1);
    expect(keys[3].rect.width).toBe(geo.vp.width);
  });

  test("interpolates 5 slides and 10 phrase halves for pinned and mobile viewports", () => {
    for (const isMobile of [false, true]) {
      const geo = makeTestStageGeometry(isMobile);
      const state = { mode: "pinned" as const, seg: 2, hold: 0, eased: 0, pos: 2 };
      const slides = interpolateSlides(geo, state);
      const phrases = interpolatePhrases(geo, state);
      expect(slides).toHaveLength(5);
      expect(phrases).toHaveLength(10);
      expect(slides[2]?.opacity).toBe(1);
    }
  });
});
