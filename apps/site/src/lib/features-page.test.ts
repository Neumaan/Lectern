import { defaultFeatures, defaultProductSettings, type PublicFeatures } from "@acme/config";
import { expect, test } from "vitest";
import { buildFeaturesPageModel } from "./features-page.ts";

test("includes how-it-works steps from marketing story copy and all enabled capabilities", () => {
  const model = buildFeaturesPageModel({
    settings: defaultProductSettings,
    features: defaultFeatures,
  });

  expect(model.storyLabel).toBe("Sample deck");
  expect(model.walkthroughBadge).toBe("Sample deck");
  expect(model.howItWorks.headline).toBe("How it works");
  expect(model.howItWorks.steps.map((step) => step.key)).toEqual(["outline", "slides", "room", "files"]);
  expect(model.howItWorks.steps[0]?.body).toContain("First, an outline.");
  expect(model.capabilities.map((card) => card.key)).toEqual([
    "artifactCatalog",
    "themeSync",
    "emailCodeSignIn",
    "googleSignIn",
    "helpPage",
    "publicSiteLink",
  ]);
  expect(model.availableArtifactTypes).toEqual(
    defaultProductSettings.artifactTypes
      .filter((item) => item.available)
      .map(({ key, label }) => ({ key, label })),
  );
});

test("omits every disabled capability card and its wording", () => {
  const cases: readonly { readonly flag: keyof PublicFeatures; readonly forbiddenTerms: readonly string[] }[] = [
    { flag: "artifactCatalog", forbiddenTerms: ["artifact catalog", "artifact types"] },
    { flag: "themeSync", forbiddenTerms: ["workspace theme", "visual appearance"] },
    { flag: "emailCodeSignIn", forbiddenTerms: ["email code", "one-time verification code"] },
    { flag: "googleSignIn", forbiddenTerms: ["google"] },
    { flag: "helpPage", forbiddenTerms: ["help center", "/help"] },
    { flag: "publicSiteLink", forbiddenTerms: ["public site link"] },
  ];

  for (const { flag, forbiddenTerms } of cases) {
    const features: PublicFeatures = {
      ...defaultFeatures,
      [flag]: false,
      // Keep at least one sign-in method enabled for realism when disabling emailCodeSignIn/googleSignIn.
      emailCodeSignIn: flag === "emailCodeSignIn" ? false : true,
      googleSignIn: flag === "googleSignIn" ? false : true,
    };
    const model = buildFeaturesPageModel({ settings: defaultProductSettings, features });
    const serialized = JSON.stringify(model).toLowerCase();

    expect(model.capabilities.some((card) => card.key === flag)).toBe(false);
    for (const term of forbiddenTerms) {
      expect(serialized).not.toContain(term);
    }
  }
});

test("reads published feature flags and custom how-it-works headline from settings", () => {
  const model = buildFeaturesPageModel({
    settings: {
      ...defaultProductSettings,
      features: {
        helpPage: false,
        artifactCatalog: false,
        themeSync: false,
        googleSignIn: false,
      },
      marketing: {
        sections: [
          {
            key: "how-it-works",
            headline: "From idea to deck",
            position: 1,
            visible: true,
          },
        ],
      },
    },
  });

  expect(model.howItWorks.headline).toBe("From idea to deck");
  expect(model.capabilities.map((card) => card.key)).toEqual(["emailCodeSignIn", "publicSiteLink"]);
  expect(model.availableArtifactTypes).toEqual([]);
});
