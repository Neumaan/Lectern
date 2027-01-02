import type { Page } from "@playwright/test";
import { expect, test } from "../playwright/workspace.ts";
import { localOrigins } from "@acme/config";

const { site, workspace: web } = localOrigins;

async function readResolvedTokens(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = "var(--background)";
    probe.style.color = "var(--foreground)";
    probe.style.borderColor = "var(--chart-2)";
    probe.style.outlineColor = "var(--chart-3)";
    probe.style.caretColor = "var(--ring)";
    document.body.append(probe);
    const styles = getComputedStyle(probe);
    const values = {
      bg: styles.backgroundColor,
      fg: styles.color,
      chart2: styles.borderColor,
      chart3: styles.outlineColor,
      ring: styles.caretColor,
      transition: getComputedStyle(document.body).transitionDuration,
    };
    probe.remove();
    return values;
  });
}

const darkTokens = {
  bg: "rgb(22, 22, 20)",
  fg: "rgb(242, 241, 237)",
  chart2: "rgb(148, 163, 184)",
  chart3: "rgb(184, 169, 154)",
  ring: "rgb(242, 241, 237)",
  transition: "1e-05s",
};

test("applies Authorship light override, light-default under dark OS, and toggled dark tokens on site", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`${site}/`);
  const siteLight = {
    bg: "rgb(255, 255, 255)",
    fg: "rgb(26, 26, 26)",
    chart2: "rgb(71, 85, 105)",
    chart3: "rgb(115, 102, 92)",
    ring: "rgb(26, 26, 26)",
    transition: "1e-05s",
  };
  expect(await readResolvedTokens(page)).toEqual(siteLight);

  // Q89: the public site stays in light mode even when the device prefers dark.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  expect(await readResolvedTokens(page)).toEqual(siteLight);

  const toggle = page.locator("footer [data-site-theme-switch]");
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  expect(await readResolvedTokens(page)).toEqual(darkTokens);
});

test("applies Authorship light and dark system tokens on workspace", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`${web}/app`);
  expect(await readResolvedTokens(page)).toEqual({
    bg: "rgb(250, 249, 246)",
    fg: "rgb(26, 26, 26)",
    chart2: "rgb(71, 85, 105)",
    chart3: "rgb(115, 102, 92)",
    ring: "rgb(26, 26, 26)",
    transition: "1e-05s",
  });

  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  expect(await readResolvedTokens(page)).toEqual(darkTokens);
});
