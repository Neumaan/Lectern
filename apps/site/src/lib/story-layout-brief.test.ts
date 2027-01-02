import { expect, test } from "vitest";
import { computeBriefFlow, fitBriefLayout } from "./story-layout-brief.ts";
import { DEFAULT_HALF_PAIRS } from "./story-layout-math.ts";

test("flows 5 paired phrases after intro and detects line splits on narrow widths", () => {
  const wide = computeBriefFlow({
    halves: DEFAULT_HALF_PAIRS,
    introWidth: 200,
    outroWidth: 200,
    maxLineWidth: 2000,
    fontSize: 40,
  });
  expect(wide.positions).toHaveLength(10);
  expect(wide.isSplit).toBe(false);

  const narrow = computeBriefFlow({
    halves: DEFAULT_HALF_PAIRS,
    introWidth: 500,
    outroWidth: 400,
    maxLineWidth: 320,
    fontSize: 40,
  });
  expect(narrow.positions).toHaveLength(10);
  expect(narrow.isSplit).toBe(true);
  expect(narrow.totalHeight).toBeGreaterThan(wide.totalHeight);
});

test("fits brief font size inside desktop and mobile paper bounds", () => {
  const desktop = fitBriefLayout({
    width: 1440,
    height: 900,
    isMobile: false,
    pad: 32,
    halves: DEFAULT_HALF_PAIRS,
    introWidth: 560,
    outroWidth: 700,
  });
  expect(desktop.briefFontSize).toBeGreaterThanOrEqual(14);
  expect(desktop.briefFontSize).toBeLessThanOrEqual(62);
  expect(desktop.paperWidth).toBe(1440 - 64);

  const mobile = fitBriefLayout({
    width: 360,
    height: 800,
    isMobile: true,
    pad: 18,
    halves: DEFAULT_HALF_PAIRS,
    introWidth: 560,
    outroWidth: 700,
  });
  expect(mobile.briefFontSize).toBeGreaterThanOrEqual(14);
  expect(mobile.briefFontSize).toBeLessThanOrEqual(30);
  expect(mobile.paperWidth).toBe(360 - 36);
});
