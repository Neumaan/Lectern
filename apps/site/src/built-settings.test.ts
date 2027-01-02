import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("projects the build's product settings into the content, localization and branding the pages render", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv(
    "PRODUCT_SETTINGS_JSON",
    JSON.stringify({
      appName: "Studio",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
      copy: { homeLead: "Welcome to the studio." },
      localization: { locale: "fr-FR" },
      branding: { faviconUrl: "/studio.ico" },
    }),
  );
  const { builtSettings } = await import("./built-settings.ts");
  expect(builtSettings.content.copy.homeLead).toBe("Welcome to the studio.");
  expect(builtSettings.content.copy.homeTitle).toBe("Home");
  expect(builtSettings.localization.locale).toBe("fr-FR");
  expect(builtSettings.branding).toEqual({ appName: "Studio", faviconUrl: "/studio.ico" });
  expect(builtSettings.supportEmail).toBeUndefined();
});

test("forwards SUPPORT_EMAIL into builtSettings when configured", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("SUPPORT_EMAIL", "help@studio.example");
  const { builtSettings } = await import("./built-settings.ts");
  expect(builtSettings.supportEmail).toBe("help@studio.example");
});
