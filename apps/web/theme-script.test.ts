import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { defaultAuthorshipTheme, THEME_COOKIE_NAME } from "@acme/config";
import { expect, test } from "vitest";

function inlineThemeScript(themeMode: string) {
  const html = readFileSync(resolve(import.meta.dirname, "index.html"), "utf8");
  const match = /<script>([\s\S]*?)<\/script>/u.exec(html);
  if (!match?.[1]) throw new Error("Expected blocking inline theme script in apps/web/index.html.");
  return match[1].replace("%SHELL_THEME_COOKIE%", THEME_COOKIE_NAME).replace("%SHELL_THEME_MODE%", themeMode);
}

function runHeadScript(cookie: string, themeMode: string = defaultAuthorshipTheme.defaultMode) {
  const dataset: Record<string, string> = {};
  runInNewContext(inlineThemeScript(themeMode), { document: { cookie, documentElement: { dataset } } });
  return dataset["theme"];
}

test("blocking head script sets data-theme before first paint and falls back to the configured mode", () => {
  expect(runHeadScript("")).toBe("system");
  expect(runHeadScript("app_theme=light")).toBe("light");
  expect(runHeadScript("session=x; app_theme=dark; other=1")).toBe("dark");
  expect(runHeadScript("app_theme=system")).toBe("system");
  expect(runHeadScript("app_theme=sepia")).toBe("system");
  expect(runHeadScript("other_app_theme=dark")).toBe("system");
  expect(runHeadScript("app_theme=darkness")).toBe("system");
  expect(runHeadScript("", "light")).toBe("light");
});
