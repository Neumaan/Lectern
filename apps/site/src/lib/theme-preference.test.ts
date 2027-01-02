import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import {
  SITE_THEME_STORAGE_KEY,
  buildThemeInitScript,
  nextSiteTheme,
  parseSiteTheme,
  readSiteTheme,
} from "./theme-preference.ts";

test("parseSiteTheme returns dark only for exact dark and defaults everything else to light", () => {
  expect(parseSiteTheme("dark")).toBe("dark");
  expect(parseSiteTheme("light")).toBe("light");
  expect(parseSiteTheme("DARK")).toBe("light");
  expect(parseSiteTheme("system")).toBe("light");
  expect(parseSiteTheme(null)).toBe("light");
  expect(parseSiteTheme(undefined)).toBe("light");
  expect(parseSiteTheme(42)).toBe("light");
  expect(parseSiteTheme({ theme: "dark" })).toBe("light");
});

test("nextSiteTheme flips between light and dark", () => {
  expect(nextSiteTheme("light")).toBe("dark");
  expect(nextSiteTheme("dark")).toBe("light");
});

test("readSiteTheme reads stored preference and falls back to light on missing or failing storage", () => {
  expect(readSiteTheme(undefined)).toBe("light");
  expect(
    readSiteTheme({
      getItem: (key) => (key === SITE_THEME_STORAGE_KEY ? "dark" : null),
    }),
  ).toBe("dark");
  expect(readSiteTheme({ getItem: () => "system" })).toBe("light");
  expect(
    readSiteTheme({
      getItem: () => {
        throw new Error("storage blocked");
      },
    }),
  ).toBe("light");
});

function runInitScript(getItem: (key: string) => string | null): string | undefined {
  const dataset: Record<string, string> = {};
  runInNewContext(buildThemeInitScript(), {
    localStorage: { getItem },
    document: { documentElement: { dataset } },
  });
  return dataset["theme"];
}

test("buildThemeInitScript sets dataset.theme before paint and ignores invalid or throwing storage", () => {
  expect(runInitScript((key) => (key === SITE_THEME_STORAGE_KEY ? "dark" : null))).toBe("dark");
  expect(runInitScript((key) => (key === SITE_THEME_STORAGE_KEY ? "light" : null))).toBe("light");
  expect(runInitScript(() => null)).toBe("light");
  expect(runInitScript(() => "DARK")).toBe("light");
  expect(
    runInitScript(() => {
      throw new Error("denied");
    }),
  ).toBe("light");
});
