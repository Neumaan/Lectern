import { describe, expect, test } from "vitest";
import { BOOKLET_CROPS, SLIDE_ART_BODIES, arcPath, wrapSvg } from "./sample-deck-art.ts";

describe("sample-deck-art", () => {
  test("arcPath formats minor and major arcs from options object", () => {
    const minor = arcPath({ cx: 100, cy: 100, r: 50, startDeg: 0, endDeg: 90 });
    expect(minor).toBe("M100.0 50.0A50 50 0 0 1 150.0 100.0");

    const major = arcPath({ cx: 100, cy: 100, r: 50, startDeg: 0, endDeg: 270 });
    expect(major).toBe("M100.0 50.0A50 50 0 1 1 50.0 100.0");
  });

  test("wrapSvg sets decorative aria-hidden and respects viewBox and aspect ratio", () => {
    expect(wrapSvg("<circle/>")).toBe(
      '<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><circle/></svg>',
    );
    expect(wrapSvg("<rect/>", "0 0 10 10", "xMidYMax meet")).toBe(
      '<svg viewBox="0 0 10 10" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><rect/></svg>',
    );
  });

  test("defines 5 slide art bodies and booklet crops without hex colors or scripts", () => {
    expect(SLIDE_ART_BODIES).toHaveLength(5);
    expect(BOOKLET_CROPS).toHaveLength(5);
    for (const body of SLIDE_ART_BODIES) {
      expect(body).not.toMatch(/<script/iu);
      expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
      expect(body).toContain("var(--slide-");
    }
    for (const crop of BOOKLET_CROPS) {
      expect(crop.split(" ")).toHaveLength(4);
    }
  });
});
