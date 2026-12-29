import { expect, test } from "../../../tests/playwright/workspace.ts";

test("fits a phone viewport and exposes its links to keyboard users", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Workspace", level: 1, exact: true })).toBeVisible();

  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflows).toBe(false);

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Lectern", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  const site = page.getByRole("link", { name: "Public site" });
  await expect(site).toBeFocused();
  await expect(site).toHaveCSS("outline-style", "solid");
  await expect(site).toHaveCSS("outline-width", "2px");
  await page.keyboard.press("Tab");
  const help = page.getByRole("link", { name: "Help" });
  await expect(help).toBeFocused();
  await expect(help).toHaveCSS("outline-style", "solid");
});

test("shows UI kit components with the kit's own sizes", async ({ page }) => {
  await page.goto("/app");
  const signOut = page.getByRole("button", { name: "Sign out", exact: true });
  await expect(signOut).toHaveCSS("height", "32px");
  await expect(signOut).toHaveCSS("padding-inline-start", "12px");
});
