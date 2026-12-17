import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import local from "../../config/local-stack.json" with { type: "json" };

const routes = [
  ["home", local.ports.site, "/"],
  ["help", local.ports.site, "/help"],
  ["workspace", local.ports.web, "/app"],
] as const;
const viewports = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

for (const [name, port, path] of routes) {
  for (const viewport of viewports) {
    test(`${name} at ${viewport.width}px passes accessibility and fits the viewport`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`http://${local.host}:${port}${path}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.keyboard.press("Tab");
      await expect(page.locator(":focus-visible")).toBeVisible();
      const audit = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(audit.violations).toEqual([]);
    });
  }
}
