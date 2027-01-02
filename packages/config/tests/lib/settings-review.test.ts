import { expect, test } from "vitest";
import { billingCatalogFor, changedSettingsFields, defaultProductSettings } from "../../index.ts";

const current = defaultProductSettings;
type ProductSettings = typeof current;

/** One edit per settings field. A new field fails typecheck here until it has an edit, so review cannot miss it. */
const edits: { [K in keyof Required<ProductSettings>]: ProductSettings[K] } = {
  appName: "Studio",
  artifactTypes: [{ key: "slides", label: "Decks", available: true }],
  theme: { defaultMode: "dark" },
  navigation: { helpLabel: "Support" },
  copy: { homeTitle: "Start" },
  signIn: { heading: "Welcome back" },
  uiLabels: { close: "Dismiss" },
  features: { helpPage: false },
  localization: { timeZone: "Asia/Kolkata" },
  deckLanguages: { offered: ["en-US"], fallback: "en-US" },
  personalInstructionsMaxLength: 1_500,
  displayNameMaxLength: 60,
  limits: { temporaryCopyTtlMs: 3_600_000 },
  rateLimits: { signedInPerMinute: 90 },
  branding: { faviconUrl: "/brand/icon.svg" },
  termsVersion: "2027-01",
  billing: { ...billingCatalogFor(current), newSalesAllowed: false },
  marketing: { defaultBillingInterval: "annual" },
  checkoutPolling: { initialDelayMs: 5_000, delayMultiplier: 2, maxDelayMs: 30_000, stopAfterMs: 120_000 },
  onboarding: { briefMaxLength: 10_000 },
  onboardingCopy: { firstPlanHeading: "Select your first plan" },
  creation: { heading: "Start a presentation" },
};

test("reports exactly the settings field an edit changes", () => {
  for (const [field, value] of Object.entries(edits)) {
    expect(changedSettingsFields(current, { ...current, [field]: value })).toEqual([field]);
  }
  expect(changedSettingsFields(current, current)).toEqual([]);
});

test("reports every settings field for a first publication", () => {
  expect(changedSettingsFields(undefined, current)).toEqual(Object.keys(edits));
});
