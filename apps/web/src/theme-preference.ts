import { THEME_COOKIE_NAME, themeModeSchema, type ThemeMode } from "@acme/config";

/** `limitsFor("workspaceAccess").themeCookieMaxAgeSeconds` of the deployment, passed in by the build. */
declare const __THEME_COOKIE_MAX_AGE_SECONDS__: number;

const themeCookiePattern = new RegExp(`(?:^|;\\s*)${THEME_COOKIE_NAME}=(light|dark|system)\\s*(?:;|$)`, "u");

/** Returns the saved theme mode from a `Cookie` header when valid, otherwise `undefined`. */
export function parseThemeCookie(cookieHeader: string): ThemeMode | undefined {
  const match = themeCookiePattern.exec(cookieHeader);
  const parsed = themeModeSchema.safeParse(match?.[1], { jitless: true });
  return parsed.success ? parsed.data : undefined;
}

/** Formats the script-readable theme mirror cookie. Never stores session credentials. */
export function formatThemeCookie(theme: ThemeMode, secure: boolean): string {
  const security = secure ? "; Secure" : "";
  return `${THEME_COOKIE_NAME}=${theme}; Path=/; SameSite=Lax; Max-Age=${__THEME_COOKIE_MAX_AGE_SECONDS__}${security}`;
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
