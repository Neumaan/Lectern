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

for (const [name, url] of [
  ["site", `${site}/`],
  ["workspace", `${web}/app`],
] as const) {
  test(`applies Authorship light and dark tokens on ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto(url);
    const lightTokens = {
      bg: "rgb(250, 249, 246)",
      fg: "rgb(26, 26, 26)",
      chart2: "rgb(71, 85, 105)",
      chart3: "rgb(115, 102, 92)",
      ring: "rgb(26, 26, 26)",
      transition: "1e-05s",
    };
    expect(await readResolvedTokens(page)).toEqual(lightTokens);

    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    if (name === "site") {
      expect(await readResolvedTokens(page)).toEqual(lightTokens);
      await page.locator("[data-site-footer]").getByRole("button", { name: "Dark", exact: true }).click();
    }
    expect(await readResolvedTokens(page)).toEqual({
      bg: "rgb(22, 22, 20)",
      fg: "rgb(242, 241, 237)",
      chart2: "rgb(148, 163, 184)",
      chart3: "rgb(184, 169, 154)",
      ring: "rgb(242, 241, 237)",
      transition: "1e-05s",
    });
  });
}
