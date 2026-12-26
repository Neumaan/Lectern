import { expect, test } from "vitest";
import {
  defaultFeatures,
  mergeFeatures,
  productSettingsSchema,
  projectPublicFeatures,
  projectPublicSettings,
  projectPublicTheme,
  publicFeaturesPath,
  publicFeaturesSchema,
} from "../../index.ts";

test("merges feature overrides and rejects unknown keys", () => {
  expect(publicFeaturesPath).toBe("/public/features");
  expect(defaultFeatures).toEqual({
    helpPage: true,
    publicSiteLink: true,
    artifactCatalog: true,
    themeSync: true,
    emailCodeSignIn: true,
    googleSignIn: true,
  });
  expect(mergeFeatures({ helpPage: false })).toEqual({
    helpPage: false,
    publicSiteLink: true,
    artifactCatalog: true,
    themeSync: true,
    emailCodeSignIn: true,
    googleSignIn: true,
  });
  expect(() => publicFeaturesSchema.parse({ ...defaultFeatures, extra: true })).toThrow();
});

test("gates API bootstrap artifacts and theme projection through the same feature policy", () => {
  const settings = {
    appName: "Studio",
    artifactTypes: [{ key: "slides", label: "Slides", available: true }],
    theme: { light: { background: "#EEF2FF" } },
    features: { artifactCatalog: false, themeSync: false },
  };
  expect(projectPublicFeatures(settings)).toEqual({
    helpPage: true,
    publicSiteLink: true,
    artifactCatalog: false,
    themeSync: false,
    emailCodeSignIn: true,
    googleSignIn: true,
  });
  expect(projectPublicSettings(settings)).toEqual({ appName: "Studio", artifactTypes: [] });
  expect(projectPublicTheme(settings)).toEqual({});
});

test("refuses settings that would turn off every sign-in method", () => {
  const base = { appName: "Studio", artifactTypes: [{ key: "slides", label: "Slides", available: true }] };
  const lockedOut = productSettingsSchema.safeParse({
    ...base,
    features: { emailCodeSignIn: false, googleSignIn: false },
  });
  expect(lockedOut.success).toBe(false);
  expect(lockedOut.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
    [["features"], "At least one sign-in method must stay enabled."],
  ]);
  expect(productSettingsSchema.safeParse({ ...base, features: { googleSignIn: false } }).success).toBe(true);
});
