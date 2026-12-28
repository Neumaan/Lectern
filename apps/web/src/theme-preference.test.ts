// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import {
  THEME_COOKIE_NAME,
  applyThemePreference,
  formatThemeCookie,
  parseThemeCookie,
  readThemeCookie,
} from "./theme-preference.ts";

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.removeProperty("color-scheme");
  document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
});

test("parses valid theme cookies and falls back to system when missing or invalid", () => {
  expect(parseThemeCookie("")).toBeUndefined();
  expect(parseThemeCookie("other=dark")).toBeUndefined();
  expect(parseThemeCookie(`other_${THEME_COOKIE_NAME}=dark`)).toBeUndefined();
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=darkness`)).toBeUndefined();
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=sepia`)).toBeUndefined();
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=light`)).toBe("light");
  expect(parseThemeCookie(`foo=bar; ${THEME_COOKIE_NAME}=dark; baz=qux`)).toBe("dark");
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=system`)).toBe("system");

  expect(readThemeCookie("")).toBe("system");
  expect(readThemeCookie(`${THEME_COOKIE_NAME}=invalid`)).toBe("system");
  expect(readThemeCookie(`${THEME_COOKIE_NAME}=dark`)).toBe("dark");
});

test("formats a script-readable mirror cookie without HttpOnly", () => {
  expect(formatThemeCookie("dark", false)).toBe("app_theme=dark; Path=/; SameSite=Lax; Max-Age=31536000");
  expect(formatThemeCookie("light", true)).toBe("app_theme=light; Path=/; SameSite=Lax; Max-Age=31536000; Secure");
});

test("applies data-theme, clears inline color-scheme for explicit modes, and mirrors the cookie", () => {
  document.documentElement.style.setProperty("color-scheme", "dark");
  applyThemePreference("light", document, "http:");
  expect(document.documentElement.dataset["theme"]).toBe("light");
  expect(document.documentElement.style.getPropertyValue("color-scheme")).toBe("");
  expect(readThemeCookie(document.cookie)).toBe("light");

  applyThemePreference("system", document, "http:");
  expect(document.documentElement.dataset["theme"]).toBe("system");
  expect(readThemeCookie(document.cookie)).toBe("system");
});
