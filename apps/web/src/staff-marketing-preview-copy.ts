export const PREVIEW_WIDTHS = [
  { id: "phone", label: "Phone (360px)", width: 360 },
  { id: "tablet", label: "Tablet (768px)", width: 768 },
  { id: "desktop", label: "Desktop (1280px)", width: 1280 },
] as const;

export const PREVIEW_THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

export type PreviewWidth = (typeof PREVIEW_WIDTHS)[number]["width"];
export type PreviewTheme = (typeof PREVIEW_THEMES)[number]["id"];

export const PREVIEW_COPY = {
  viewportWidthLabel: "Preview viewport width",
  appearanceLabel: "Preview appearance",
  recommendedPlanLabel: "Recommended plan",
  noPlanLabel: "None",
  countriesLabel: "Countries",
} as const;

export function previewThemeLabel(theme: PreviewTheme): string {
  return theme === "light" ? "Light" : "Dark";
}

export function formatPreviewMeta(width: PreviewWidth, theme: PreviewTheme): string {
  return `${width}px · ${previewThemeLabel(theme)}`;
}

export function formatCountriesValue(countries: readonly string[]): string {
  return countries.length === 0 ? "0" : `${countries.length} (${countries.join(", ")})`;
}
