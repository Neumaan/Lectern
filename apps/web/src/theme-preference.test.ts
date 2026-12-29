// @vitest-environment jsdom
import { THEME_COOKIE_NAME } from "@acme/config";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { applyThemePreference, formatThemeCookie, parseThemeCookie } from "./theme-preference.ts";

beforeEach(() => vi.stubGlobal("__THEME_COOKIE_MAX_AGE_SECONDS__", 600));

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.removeProperty("color-scheme");
  document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
});

test("parses valid theme cookies and ignores missing or invalid ones", () => {
  expect(parseThemeCookie("")).toBeUndefined();
  expect(parseThemeCookie("other=dark")).toBeUndefined();
  expect(parseThemeCookie(`other_${THEME_COOKIE_NAME}=dark`)).toBeUndefined();
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=darkness`)).toBeUndefined();
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=sepia`)).toBeUndefined();
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=light`)).toBe("light");
  expect(parseThemeCookie(`foo=bar; ${THEME_COOKIE_NAME}=dark; baz=qux`)).toBe("dark");
  expect(parseThemeCookie(`${THEME_COOKIE_NAME}=system`)).toBe("system");
});

test("formats a script-readable mirror cookie without HttpOnly", () => {
  expect(formatThemeCookie("dark", false)).toBe("app_theme=dark; Path=/; SameSite=Lax; Max-Age=600");
  expect(formatThemeCookie("light", true)).toBe("app_theme=light; Path=/; SameSite=Lax; Max-Age=600; Secure");
});

test("applies data-theme, clears inline color-scheme for explicit modes, and mirrors the cookie", () => {
  document.documentElement.style.setProperty("color-scheme", "dark");
  applyThemePreference("light", document, "http:");
  expect(document.documentElement.dataset["theme"]).toBe("light");
  expect(document.documentElement.style.getPropertyValue("color-scheme")).toBe("");
  expect(parseThemeCookie(document.cookie)).toBe("light");

  applyThemePreference("system", document, "http:");
  expect(document.documentElement.dataset["theme"]).toBe("system");
  expect(parseThemeCookie(document.cookie)).toBe("system");
});
