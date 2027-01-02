import { describe, expect, test } from "vitest";
import { interpolatePhrases, phraseKeysForHalf } from "./story-layout-phrases.ts";
import { makeTestStageGeometry } from "./story-layout-test-fixture.ts";

describe("story-layout-phrases", () => {
  test("computes 5 outline rows on desktop and mobile with positive font size", () => {
    for (const isMobile of [false, true]) {
      const geo = makeTestStageGeometry(isMobile);
      expect(geo.outline.outlineRows).toHaveLength(5);
      expect(geo.outline.outlineFontSize).toBeGreaterThanOrEqual(11);
    }
  });

  test("builds 5 keyframes per phrase half and keeps only phrase 2 visible in room/files", () => {
    const geo = makeTestStageGeometry(false);
    const featured = phraseKeysForHalf(geo, 2, 0);
    const secondary = phraseKeysForHalf(geo, 0, 1);
    expect(featured).toHaveLength(5);
    expect([featured[3].opacity, featured[4].opacity]).toEqual([1, 1]);
    expect([secondary[3].opacity, secondary[4].opacity]).toEqual([0, 0]);
  });

  test("interpolates 10 phrase halves across transitions", () => {
    const geo = makeTestStageGeometry(false);
    const state = { mode: "pinned" as const, seg: 0, hold: 0.5, eased: 0.5, pos: 0.5 };
    const phrases = interpolatePhrases(geo, state);
    expect(phrases).toHaveLength(10);
    expect(phrases[0]?.opacity).toBe(1);
    expect(phrases[9]?.half).toBe(1);
  });
});
