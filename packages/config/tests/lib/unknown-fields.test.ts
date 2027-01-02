import { expect, test } from "vitest";
import {
  defaultProductSettings,
  defaultPublicContent,
  ignoreUnknownFields,
  keepUnknownFields,
  productSettingsSchema,
  publicContentSchema,
  publicFeaturesSchema,
  unknownFieldPaths,
} from "../../index.ts";

const newerContent = {
  ...defaultPublicContent,
  uiLabels: { ...defaultPublicContent.uiLabels, close: "Shut", dockPanel: "Dock panel" },
  footer: { legalLabel: "Legal" },
};

test("drops the fields a schema does not know at every depth and leaves the input alone", () => {
  const input = structuredClone(newerContent);
  expect(publicContentSchema.safeParse(input).success).toBe(false);
  expect(ignoreUnknownFields(publicContentSchema).safeParse(input).data).toEqual({
    ...defaultPublicContent,
    uiLabels: { ...defaultPublicContent.uiLabels, close: "Shut" },
  });
  expect(input).toEqual(newerContent);
});

test("still rejects a known field that is wrong or missing, and a broken rule across fields", () => {
  const content = ignoreUnknownFields(publicContentSchema);
  const labels = { ...newerContent.uiLabels, close: "<b>" };
  const wrong = content.safeParse({ ...newerContent, uiLabels: labels });
  expect(wrong.error?.issues.map(({ path }) => path)).toEqual([["uiLabels", "close"]]);
  expect(content.safeParse({ footer: newerContent.footer }).success).toBe(false);
  expect(content.safeParse("not an object").success).toBe(false);
  const noSignIn = {
    helpPage: true,
    publicSiteLink: true,
    artifactCatalog: true,
    themeSync: true,
    emailCodeSignIn: false,
    googleSignIn: false,
    passkeySignIn: true,
  };
  expect(ignoreUnknownFields(publicFeaturesSchema).safeParse(noSignIn).success).toBe(false);
});

const [firstType] = defaultProductSettings.artifactTypes;
const newerSettings = {
  ...defaultProductSettings,
  appName: "  Lectern  ",
  uiLabels: { dockPanel: "Dock panel" },
  artifactTypes: [{ ...firstType, icon: "deck" }],
};

test("keeps unknown fields beside the values it checked, and names where they are", () => {
  expect(keepUnknownFields(productSettingsSchema).safeParse(newerSettings).data).toEqual({
    ...newerSettings,
    appName: "Lectern",
  });
  expect(unknownFieldPaths(productSettingsSchema, newerSettings).toSorted()).toEqual([
    "artifactTypes.*.icon",
    "uiLabels.dockPanel",
  ]);
  expect(unknownFieldPaths(productSettingsSchema, defaultProductSettings)).toEqual([]);
  expect(keepUnknownFields(productSettingsSchema).safeParse({ ...newerSettings, appName: 1 }).success).toBe(false);
});
