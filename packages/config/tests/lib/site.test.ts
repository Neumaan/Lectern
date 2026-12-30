import { expect, test } from "vitest";
import {
  defaultBranding,
  formatDateTime,
  localOrigins,
  mergeLocalization,
  parseApiEnv,
  parseSiteEnv,
  parseWebEnv,
  productSettingsSchema,
  projectPublicBranding,
  publicBrandingSchema,
} from "../../index.ts";

const base = { appName: "Studio", artifactTypes: [{ key: "slides", label: "Slides", available: true }] };

test("builds every local origin from the local stack, with the workspace on its own host", () => {
  expect(localOrigins).toEqual({
    site: "http://site.workspace.localhost:4321",
    guest: "http://localhost:4321",
    workspace: "http://workspace.localhost:5173",
    workspaceUrl: "http://workspace.localhost:5173/app",
    api: "http://127.0.0.1:3000",
  });
  expect(parseApiEnv({ APP_PROFILE: "local" }).workspaceOrigin).toBe(localOrigins.workspace);
  expect(parseSiteEnv({ APP_PROFILE: "local" }).workspaceUrl).toBe(localOrigins.workspaceUrl);
  const web = parseWebEnv({ APP_PROFILE: "local" });
  expect([web.publicSiteOrigin, web.apiOrigin]).toEqual([localOrigins.site, localOrigins.api]);
});

test("publishes the favicon with the rest of the branding", () => {
  expect(defaultBranding).toEqual({ faviconUrl: "/favicon.png" });
  expect(projectPublicBranding(base)).toEqual({ appName: "Studio", faviconUrl: "/favicon.png" });
  const branded = { ...base, branding: { faviconUrl: "https://cdn.example.com/icon.png" } };
  expect(projectPublicBranding(branded).faviconUrl).toBe("https://cdn.example.com/icon.png");
  for (const faviconUrl of ["javascript:alert(1)", "//evil.example/icon.png", "http://cdn.example.com/icon.png"]) {
    expect(() => productSettingsSchema.parse({ ...base, branding: { faviconUrl } })).toThrow();
  }
});

test("the site refuses served branding whose favicon is not a site path or an HTTPS URL", () => {
  const served = (faviconUrl: string) => publicBrandingSchema.safeParse({ appName: "Studio", faviconUrl }).success;
  expect([served("/favicon.png"), served("https://cdn.example.com/icon.png")]).toEqual([true, true]);
  expect(
    ["javascript:alert(1)", "//evil.example/icon.png", "http://cdn.example.com/icon.png"].map(served),
  ).toEqual([false, false, false]);
});

test("accepts only favicon formats the site build can link, whatever the case, query or hash", () => {
  const publishable = (faviconUrl: string) =>
    productSettingsSchema.safeParse({ ...base, branding: { faviconUrl } }).success;
  const accepted = [
    "/favicon.ico",
    "/brand/icon.GIF",
    "/brand/icon.jpg",
    "/brand/icon.JPEG",
    "/icon.png",
    "/brand/icon.Svg",
    "https://cdn.example.com/icon.png?v=3",
    "https://cdn.example.com/icon.svg#light",
  ];
  expect(accepted.filter((url) => !publishable(url))).toEqual([]);
  const refused = [
    "/favicon",
    "/brand/icon.webp",
    "/brand/icon.png.html",
    "https://cdn.example.com/icon",
    "https://cdn.example.com/icon?format=.png",
    "https://cdn.example.com/icon#.svg",
  ];
  expect(refused.filter((url) => publishable(url))).toEqual([]);
  expect(publicBrandingSchema.safeParse({ appName: "Studio", faviconUrl: "/brand/icon.webp" }).success).toBe(
    false,
  );
});

test("formats dates with the published date and time style", () => {
  const when = "2026-12-26T09:30:00.000Z";
  expect(formatDateTime(when)).toBe("Dec 26, 2026, 9:30 AM");
  expect(formatDateTime(when, mergeLocalization({ dateStyle: "long", timeStyle: "medium" }))).toBe(
    "December 26, 2026 at 9:30:00 AM",
  );
});
