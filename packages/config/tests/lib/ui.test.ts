import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { authorshipThemeSchema, defaultAuthorshipTheme } from "../../index.ts";

function toKebab(key: string): string {
  return key.replace(/([A-Z0-9])/gu, "-$1").toLowerCase();
}

test("validates Authorship defaults with system mode and Slate/Warm Taupe chart tokens", () => {
  const parsed = authorshipThemeSchema.parse(defaultAuthorshipTheme);
  expect(parsed.name).toBe("Authorship");
  expect(parsed.defaultMode).toBe("system");
  expect(parsed.light.background).toBe("#FAF9F6");
  expect(parsed.dark.background).toBe("#161614");
  expect(parsed.light.chart2).toBe("#475569");
  expect(parsed.light.chart3).toBe("#73665C");
  expect(parsed.dark.chart2).toBe("#94A3B8");
  expect(parsed.dark.chart3).toBe("#B8A99A");
});

test("keeps packages/ui tokens.css and theme.css in sync with defaultAuthorshipTheme", () => {
  const uiDir = resolve(import.meta.dirname, "../../../ui");
  const tokensCss = readFileSync(resolve(uiDir, "tokens.css"), "utf8").toLowerCase();
  const themeCss = readFileSync(resolve(uiDir, "theme.css"), "utf8").toLowerCase();
  const darkMap = new Map(Object.entries(defaultAuthorshipTheme.dark));

  for (const [key, lightValue] of Object.entries(defaultAuthorshipTheme.light)) {
    const cssVar = `--${toKebab(key)}`;
    const darkValue = darkMap.get(key);
    expect(tokensCss).toContain(
      `${cssVar}: light-dark(${lightValue.toLowerCase()}, ${String(darkValue).toLowerCase()});`,
    );
    if (!key.startsWith("chart")) {
      expect(themeCss).toContain(`--color-${toKebab(key)}: var(${cssVar});`);
    }
  }
});
