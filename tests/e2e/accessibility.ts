import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Phone, tablet and desktop. */
export const viewports = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
] as const;

/** Fails on any WCAG A or AA violation that axe finds in the page's current state. */
export async function auditAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
    .analyze();
  expect(
    violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
}

/** Fails when the page scrolls sideways or opens with its heading out of view. */
export async function fitViewport(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
}

/** Switches a public marketing page to dark theme via the footer control and returns to the top. */
export async function switchSiteDarkFromFooter(page: Page) {
  const toggle = page.locator("footer [data-site-theme-switch]");
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
}
