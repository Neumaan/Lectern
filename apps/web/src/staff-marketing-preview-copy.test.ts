import { describe, expect, test } from "vitest";
import {
  PREVIEW_COPY,
  PREVIEW_THEMES,
  PREVIEW_WIDTHS,
  formatCountriesValue,
  formatPreviewMeta,
  previewThemeLabel,
} from "./staff-marketing-preview-copy.ts";

describe("staff-marketing-preview-copy", () => {
  test("exposes viewport width and theme presets plus control labels", () => {
    expect(PREVIEW_WIDTHS.map((preset) => preset.width)).toEqual([360, 768, 1280]);
    expect(PREVIEW_THEMES.map((preset) => preset.id)).toEqual(["light", "dark"]);
    expect(PREVIEW_COPY.viewportWidthLabel).toBe("Preview viewport width");
    expect(PREVIEW_COPY.appearanceLabel).toBe("Preview appearance");
    expect(PREVIEW_COPY.recommendedPlanLabel).toBe("Recommended plan");
    expect(PREVIEW_COPY.noPlanLabel).toBe("None");
    expect(PREVIEW_COPY.countriesLabel).toBe("Countries");
  });

  test("formats preview theme label, viewport metadata, and country summaries", () => {
    expect(previewThemeLabel("light")).toBe("Light");
    expect(previewThemeLabel("dark")).toBe("Dark");
    expect(formatPreviewMeta(360, "dark")).toBe("360px · Dark");
    expect(formatPreviewMeta(1280, "light")).toBe("1280px · Light");
    expect(formatCountriesValue([])).toBe("0");
    expect(formatCountriesValue(["US", "IN"])).toBe("2 (US, IN)");
  });
});
