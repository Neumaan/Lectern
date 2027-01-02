import { APP_ROUTES } from "@acme/config";
import { expect, test } from "vitest";
import {
  HOME_CAPABILITIES,
  HOME_ROUTES,
  SECTION_KEYS,
  buildHomeFaqItems,
  buildHomeJsonLd,
  buildHowItWorksSteps,
  exampleHref,
  formatCreditsLabel,
  formatIntervalText,
  formatPlanChoiceLabel,
  formatSlideMeta,
  formatStepNumber,
  formatStoryBadge,
  formatTaxIntervalMeta,
  templateHref,
} from "./home-copy.ts";
import type { PricingPageModel } from "./pricing-page.ts";

function samplePricingModel(): PricingPageModel {
  return {
    defaultInterval: "monthly",
    newSalesAllowed: true,
    actionHref: "https://app.example.test/sign-up",
    plans: [
      {
        key: "pro",
        label: "Pro",
        order: 1,
        monthlyCredits: 500,
        recommended: true,
        monthly: {
          intervalMonths: 1,
          usdCents: 3000,
          priceFormatted: "$30.00",
          taxIncluded: false,
          taxLabel: "Tax excluded",
        },
        annual: null,
        annualSavings: null,
        actionHref: "https://app.example.test/sign-up",
      },
    ],
    sharedFeatures: [],
    creditPacks: [],
    buyerCountries: [],
    showCountryRestrictions: false,
  };
}

test("uses APP_ROUTES.help and exposes expected section keys and routes", () => {
  expect(HOME_ROUTES.help).toBe(APP_ROUTES.help);
  expect(SECTION_KEYS.howItWorks).toBe("how-it-works");
  expect(templateHref("board-deck")).toBe("/templates/board-deck");
  expect(exampleHref("school-budget")).toBe("/examples/school-budget");
});

test("parameterizes appName in how-it-works steps and FAQ items", () => {
  const steps = buildHowItWorksSteps("DeckCraft");
  expect(steps).toHaveLength(3);
  expect(steps[1]?.description).toContain("DeckCraft");
  expect(steps[1]?.description).not.toContain("Lectern");

  const faq = buildHomeFaqItems("DeckCraft");
  expect(faq).toHaveLength(5);
  expect(faq[0]?.question).toContain("DeckCraft");
  expect(faq[0]?.answer).toContain("DeckCraft");
  expect(faq[2]?.answer).toContain("DeckCraft");
  expect(JSON.stringify(faq)).not.toContain("Lectern");
});

test("exposes capabilities and formatting helpers", () => {
  expect(HOME_CAPABILITIES).toHaveLength(4);
  expect(formatStepNumber(0)).toBe("01");
  expect(formatStepNumber(4)).toBe("05");
  expect(formatSlideMeta("Clock", "Your words", false)).toBe("Clock · Your words");
  expect(formatSlideMeta("Sleep chart", "AASM", true)).toBe("Sleep chart · AI: AASM");
  expect(formatIntervalText(12)).toBe("per year");
  expect(formatIntervalText(1)).toBe("per month");
  expect(formatCreditsLabel(1500, "en-US")).toBe("1,500 credits per month");
  expect(formatPlanChoiceLabel("Pro")).toBe("Choose Pro");
  expect(formatStoryBadge("Outline", "Sample")).toBe("Outline · Sample");
  expect(formatTaxIntervalMeta(12, "Tax included")).toBe("per year · Tax included");
  expect(formatTaxIntervalMeta(1, undefined)).toBe("per month · Tax excluded");
});

test("builds WebSite, SoftwareApplication, and FAQPage JSON-LD entries", () => {
  const jsonLd = buildHomeJsonLd({
    appName: "DeckCraft",
    description: "Make decks cleanly.",
    canonicalUrl: "https://site.example.test/",
    pricingModel: samplePricingModel(),
    faqItems: buildHomeFaqItems("DeckCraft"),
  });
  expect(jsonLd).toHaveLength(3);
  expect(jsonLd[1]).toMatchObject({
    "@type": "SoftwareApplication",
    name: "DeckCraft",
    offers: [{ name: "Pro", price: "30.00", priceCurrency: "USD" }],
  });
});
