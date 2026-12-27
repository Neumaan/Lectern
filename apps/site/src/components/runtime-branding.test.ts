// @vitest-environment jsdom
import { defaultAuthorshipTheme } from "@acme/config";
import { beforeEach, expect, test } from "vitest";
import { applyBranding } from "./runtime-branding.ts";

beforeEach(() => {
  document.head.innerHTML = [
    "<title>Home | Lectern</title>",
    '<link rel="shortcut icon" href="/favicon.png" type="image/png">',
    '<meta property="og:site_name" content="Lectern">',
  ].join("");
  document.body.innerHTML = '<a class="site-title" href="/"><span>Lectern</span></a>';
});

test("applies the published product name to the header and Open Graph site name, not the title", () => {
  applyBranding(document, { appName: "Studio & Co", faviconUrl: "/favicon.png" });
  expect(document.title).toBe("Home | Lectern");
  expect(document.querySelector(".site-title span")?.textContent).toBe("Studio & Co");
  expect(document.querySelector('meta[property="og:site_name"]')?.getAttribute("content")).toBe("Studio & Co");
});

test("points the page icon at the published favicon and lets the browser detect its type", () => {
  applyBranding(document, { appName: "Lectern", faviconUrl: "https://cdn.example.test/studio.svg" });
  const icon = document.querySelector('link[rel~="icon"]');
  expect(icon?.getAttribute("href")).toBe("https://cdn.example.test/studio.svg");
  expect(icon?.hasAttribute("type")).toBe(false);
});

test("keeps the built icon and its type when the published favicon is the same", () => {
  applyBranding(document, { appName: "Lectern", faviconUrl: "/favicon.png" });
  const icon = document.querySelector('link[rel~="icon"]');
  expect(icon?.getAttribute("href")).toBe("/favicon.png");
  expect(icon?.getAttribute("type")).toBe("image/png");
});

test("applies the published theme to the root element", () => {
  applyBranding(document, {
    appName: "Lectern",
    faviconUrl: "/favicon.png",
    theme: {
      ...defaultAuthorshipTheme,
      defaultMode: "dark",
      light: { ...defaultAuthorshipTheme.light, background: "#FFFFFF" },
      dark: { ...defaultAuthorshipTheme.dark, background: "#10122A" },
    },
  });
  expect(document.documentElement.style.getPropertyValue("--background")).toBe("light-dark(#FFFFFF, #10122A)");
  expect(document.documentElement.style.getPropertyValue("color-scheme")).toBe("dark");
});
