import { themeModeSchema, type ThemeMode } from "@acme/config";

export const THEME_COOKIE_NAME = "app_theme";

const themeCookiePattern = new RegExp(`(?:^|;\\s*)${THEME_COOKIE_NAME}=(light|dark|system)\\s*(?:;|$)`, "u");

/** Returns the saved theme mode from a `Cookie` header when valid, otherwise `undefined`. */
export function parseThemeCookie(cookieHeader: string): ThemeMode | undefined {
  const match = themeCookiePattern.exec(cookieHeader);
  const parsed = themeModeSchema.safeParse(match?.[1], { jitless: true });
  return parsed.success ? parsed.data : undefined;
}

/** Returns the saved theme mode from a `Cookie` header, falling back to `system`. */
export function readThemeCookie(cookieHeader: string): ThemeMode {
  return parseThemeCookie(cookieHeader) ?? "system";
}

/** Formats the script-readable theme mirror cookie. Never stores session credentials. */
export function formatThemeCookie(theme: ThemeMode, secure: boolean): string {
  const security = secure ? "; Secure" : "";
  return `${THEME_COOKIE_NAME}=${theme}; Path=/; SameSite=Lax; Max-Age=31536000${security}`;
}

/** Sets `html[data-theme]` and mirrors the saved preference to the theme cookie. */
export function applyThemePreference(
  theme: ThemeMode,
  doc: Document = document,
  protocol: string = window.location.protocol,
): void {
  doc.documentElement.dataset["theme"] = theme;
  if (theme === "light" || theme === "dark") {
    doc.documentElement.style.removeProperty("color-scheme");
  }
  doc.cookie = formatThemeCookie(theme, protocol === "https:");
}
