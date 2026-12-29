import { z } from "zod";
import authorshipDefaults from "../defaults/authorship.json" with { type: "json" };

const cssColorSchema = z
  .string()
  .regex(/^(?:#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})|rgb\([0-9.,/%+\- ]+\))$/u);

export const authorshipModeSchema = z
  .object({
    background: cssColorSchema,
    foreground: cssColorSchema,
    surface: cssColorSchema,
    surfaceForeground: cssColorSchema,
    surfaceElevated: cssColorSchema,
    surfaceElevatedForeground: cssColorSchema,
    surfaceSunken: cssColorSchema,
    popover: cssColorSchema,
    popoverForeground: cssColorSchema,
    overlayScrim: cssColorSchema,
    primary: cssColorSchema,
    primaryHover: cssColorSchema,
    primaryPressed: cssColorSchema,
    primaryForeground: cssColorSchema,
    secondary: cssColorSchema,
    secondaryHover: cssColorSchema,
    secondaryForeground: cssColorSchema,
    muted: cssColorSchema,
    mutedForeground: cssColorSchema,
    accent: cssColorSchema,
    accentForeground: cssColorSchema,
    selection: cssColorSchema,
    selectionSoft: cssColorSchema,
    selectionForeground: cssColorSchema,
    link: cssColorSchema,
    linkHover: cssColorSchema,
    border: cssColorSchema,
    borderStrong: cssColorSchema,
    input: cssColorSchema,
    inputBg: cssColorSchema,
    ring: cssColorSchema,
    disabledBg: cssColorSchema,
    disabledForeground: cssColorSchema,
    destructive: cssColorSchema,
    destructiveForeground: cssColorSchema,
    destructiveSoftBg: cssColorSchema,
    destructiveSoftBorder: cssColorSchema,
    destructiveSoftFg: cssColorSchema,
    success: cssColorSchema,
    successForeground: cssColorSchema,
    successSoftBg: cssColorSchema,
    successSoftBorder: cssColorSchema,
    successSoftFg: cssColorSchema,
    warning: cssColorSchema,
    warningForeground: cssColorSchema,
    warningSoftBg: cssColorSchema,
    warningSoftBorder: cssColorSchema,
    warningSoftFg: cssColorSchema,
    info: cssColorSchema,
    infoForeground: cssColorSchema,
    infoSoftBg: cssColorSchema,
    infoSoftBorder: cssColorSchema,
    infoSoftFg: cssColorSchema,
    authorAi: cssColorSchema,
    authorAiForeground: cssColorSchema,
    authorAiEdge: cssColorSchema,
    authorAiSoft: cssColorSchema,
    authorGuest: cssColorSchema,
    authorGuestForeground: cssColorSchema,
    authorGuestSoft: cssColorSchema,
    authorGuestBorder: cssColorSchema,
    chart1: cssColorSchema,
    chart2: cssColorSchema,
    chart3: cssColorSchema,
    chart4: cssColorSchema,
    chart5: cssColorSchema,
    chart6: cssColorSchema,
    chartGrid: cssColorSchema,
    skeleton: cssColorSchema,
    skeletonHighlight: cssColorSchema,
  })
  .strict();

export const themeModeSchema = z.enum(["system", "light", "dark"]);
/** The script-readable cookie that mirrors the account's theme, so the first paint matches it. */
export const THEME_COOKIE_NAME = "app_theme";

export const authorshipThemeSchema = z
  .object({
    name: z.literal("Authorship"),
    defaultMode: themeModeSchema,
    light: authorshipModeSchema,
    dark: authorshipModeSchema,
  })
  .strict();

export type ThemeMode = z.infer<typeof themeModeSchema>;
export type AuthorshipModeTokens = z.infer<typeof authorshipModeSchema>;
export type AuthorshipTheme = z.infer<typeof authorshipThemeSchema>;

export function applyAuthorshipTheme(
  theme: AuthorshipTheme,
  style: { setProperty(name: string, value: string): void; removeProperty?(name: string): string },
) {
  if (theme.defaultMode === "system") {
    style.removeProperty?.("color-scheme");
  } else {
    style.setProperty("color-scheme", theme.defaultMode);
  }
  for (const token of authorshipModeSchema.keyof().options) {
    const property = token.replace(/[A-Z0-9]/gu, (part) => `-${part.toLowerCase()}`);
    style.setProperty(`--${property}`, `light-dark(${theme.light[token]}, ${theme.dark[token]})`);
  }
}

export const defaultAuthorshipTheme: AuthorshipTheme = authorshipThemeSchema.parse(authorshipDefaults, {
  jitless: true,
});
