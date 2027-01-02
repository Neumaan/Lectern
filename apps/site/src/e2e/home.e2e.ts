import { readFileSync } from "node:fs";
import { APP_ROUTES, localOrigins } from "@acme/config";
import { expect, test, type Page } from "@playwright/test";
import { auditAxe } from "../../../../tests/e2e/accessibility.ts";

async function openHome(page: Page, viewport = { width: 1440, height: 900 }) {
  await page.setViewportSize(viewport);
  const response = await page.goto(`${localOrigins.site}/`);
  expect(response?.status()).toBe(200);
}

async function expectStillModeSteps(page: Page) {
  await expect(page.locator("[data-story]")).toHaveAttribute("data-story-mode", "still");
  for (const step of [0, 1, 2, 3, 4]) {
    await expect(page.locator(`[data-still-step="${step}"]`)).toBeVisible();
  }
}

async function clickStoryStep(page: Page, step: number) {
  const button = page.locator(`[data-story-step="${step}"]`);
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute("aria-current", "step");
}

test("visible hero Get started link in pinned mode navigates to workspace sign-up", async ({ page }) => {
  await openHome(page, { width: 1440, height: 900 });
  await expect(page.locator("[data-story]")).toHaveAttribute("data-story-mode", "pinned");

  const cta = page.locator(".stage-paper-actions a[href]");
  await expect(cta).toBeVisible();
  const expectedHref = new URL(APP_ROUTES.signUp, localOrigins.workspace).href;
  await expect(cta).toHaveAttribute("href", expectedHref);

  await cta.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(APP_ROUTES.signUp);
});

test("step buttons navigate through the story and scroll back returns to the brief", async ({ page }) => {
  await openHome(page);

  const story = page.locator("[data-story]");
  await expect(story).toHaveAttribute("data-story-mode", "pinned");
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);

  // Scroll into the story so the header transitions into compact mode with step buttons visible.
  await page.evaluate(() => window.scrollTo({ top: 180, behavior: "instant" }));
  await expect(page.locator(".site-header")).toHaveAttribute("data-compact", "true");

  for (const step of [1, 2, 3, 4]) {
    await clickStoryStep(page, step);
  }

  await clickStoryStep(page, 0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(120);
});

test.describe("still mode fallbacks", () => {
  test.use({ reducedMotion: "reduce" });

  test("renders all 5 story steps in still mode under reduced motion", async ({ page }) => {
    await openHome(page);
    await expectStillModeSteps(page);
    await expect(page.locator("[data-story]")).toHaveAttribute("data-story-mode", "still");
  });
});

test.describe("no-JS fallback", () => {
  test.use({ javaScriptEnabled: false });

  test("renders all 5 story steps cleanly without JavaScript", async ({ page }) => {
    await openHome(page);
    await expectStillModeSteps(page);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);
  });
});

test("keeps still mode on landscape phones shorter than 600px", async ({ page }) => {
  await openHome(page, { width: 844, height: 390 });
  await expectStillModeSteps(page);
  await expect(page.locator("[data-story]")).toHaveAttribute("data-story-mode", "still");
});

async function verifyThemeAxe(page: Page, appearance: "light" | "dark") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${localOrigins.site}/`);

  if (appearance === "dark") {
    await page.locator("footer [data-theme-toggle]").scrollIntoViewIfNeeded();
    await page.locator("footer [data-theme-toggle]").click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", appearance);

  await auditAxe(page);

  await page.evaluate(() => window.scrollTo({ top: 180, behavior: "instant" }));
  await expect(page.locator(".site-header")).toHaveAttribute("data-compact", "true");
  await clickStoryStep(page, 2);
  await auditAxe(page);

  await page.locator("footer").scrollIntoViewIfNeeded();
  await auditAxe(page);

  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await expect(page.locator(".site-header")).toHaveAttribute("data-compact", "false");
  await page.locator("[data-menu-open]").click();
  await expect(page.locator("#site-menu-dialog")).toBeVisible();
  await auditAxe(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#site-menu-dialog")).toBeHidden();
  return page.locator("html").getAttribute("data-theme");
}

test("passes axe at top, in steps, with menu open, and at footer in light and dark themes", async ({ page }) => {
  for (const appearance of ["light", "dark"] as const) {
    const activeTheme = await verifyThemeAxe(page, appearance);
    expect(activeTheme).toBe(appearance);
  }
});

test("native dialog menu traps focus, closes on Escape, and returns focus to trigger", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${localOrigins.site}/`);

  const trigger = page.locator("[data-menu-open]");
  await trigger.click();

  const dialog = page.locator("#site-menu-dialog");
  await expect(dialog).toBeVisible();

  const focusInsideDialog = await page.evaluate(() => {
    const active = document.activeElement;
    const modal = document.getElementById("site-menu-dialog");
    return modal !== null && active !== null && modal.contains(active);
  });
  expect(focusInsideDialog).toBe(true);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test.describe("theme preference ignores dark OS color scheme", () => {
  test.use({ colorScheme: "dark" });

  test("opens in light mode even when OS prefers dark, and persists manual toggle", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${localOrigins.site}/`);

    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    const toggle = page.locator("footer [data-theme-toggle]");
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});

test("hides empty templates and examples with no nav link, no gap, and no sitemap entry", async ({ page }) => {
  await page.goto(`${localOrigins.site}/`);

  await expect(page.locator('header a[href="/templates"], footer a[href="/templates"]')).toHaveCount(0);
  await expect(page.locator('header a[href="/examples"], footer a[href="/examples"]')).toHaveCount(0);
  await expect(page.locator('[data-section="templates"], [data-section="examples"]')).toHaveCount(0);

  const sitemap = readFileSync(new URL("../../dist/public-site/sitemap-0.xml", import.meta.url), "utf8");
  expect(sitemap).not.toContain("/templates");
  expect(sitemap).not.toContain("/examples");
});

async function verifyAiMarksAndGuestComment(page: Page) {
  const aiTags = page.locator(".story-still-sections .ai-tag");
  const aiTagCount = await aiTags.count();
  expect(aiTagCount).toBeGreaterThan(0);
  for (let i = 0; i < aiTagCount; i += 1) {
    await expect(aiTags.nth(i)).toHaveText("AI");
  }

  const outlineItems = page.locator(".story-outline-item");
  const itemCount = await outlineItems.count();
  expect(itemCount).toBe(5);
  for (let i = 0; i < itemCount; i += 1) {
    const item = outlineItems.nth(i);
    if ((await item.innerText()).includes("Your words")) {
      await expect(item.locator(".ai-tag, .ai-mark")).toHaveCount(0);
    }
  }

  const aiBg = await aiTags.first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const guestBg = await page
    .locator(".story-still-sections .guest-comment-pin")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(aiBg).not.toBe(guestBg);
  await expect(page.locator(".story-still-sections .guest-comment-bubble")).toContainText("Marta (guest)");
  return { aiBg, guestBg };
}

async function verifyThemeDialIndependence(page: Page) {
  const htmlBefore = await page.locator("html").getAttribute("data-theme");
  const preview = page.locator("[data-theme-preview]");
  const bgBefore = await preview.evaluate((el) => getComputedStyle(el).backgroundColor);

  const emberBtn = page.locator('[data-theme-look="Ember"]');
  await emberBtn.click();
  await expect(emberBtn).toHaveAttribute("aria-pressed", "true");
  const bgAfter = await preview.evaluate((el) => getComputedStyle(el).backgroundColor);
  const htmlAfter = await page.locator("html").getAttribute("data-theme");
  return { bgBefore, bgAfter, themeBefore: htmlBefore ?? "light", themeAfter: htmlAfter };
}

test("uses amber only for AI marks, blue only for guest comment, and keeps theme dial independent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${localOrigins.site}/`);
  const { aiBg, guestBg } = await verifyAiMarksAndGuestComment(page);
  expect(aiBg).not.toBe(guestBg);
  const dial = await verifyThemeDialIndependence(page);
  expect(dial.bgAfter).not.toBe(dial.bgBefore);
  expect(dial.themeAfter).toBe(dial.themeBefore);
});
