import { billingCatalogFor, defaultProductSettings } from "@acme/config";
import { expect, test } from "vitest";
import { buildPricingPageModel } from "./pricing-page.ts";
import {
  examplesPageCopy,
  formatCount,
  formatStepNumber,
  formatTemplateFilterCount,
  pricingCardView,
  pricingPageCopy,
  PUBLIC_ROUTES,
  SLIDE_PREVIEW_COPY,
  templateCardView,
  templatesPageCopy,
  titleWithApp,
} from "./public-pages-copy.ts";

test("interpolates appName without hardcoding a product brand", () => {
  expect(titleWithApp("Pricing", "DeckStudio")).toBe("Pricing — DeckStudio");
  expect(pricingPageCopy("DeckStudio").fallbackDescription).toContain("DeckStudio");
  expect(templatesPageCopy("DeckStudio").lead).toContain("DeckStudio");
  expect(examplesPageCopy("DeckStudio").emptyBody).toContain("DeckStudio");
  expect(PUBLIC_ROUTES.pricing).toBe("/pricing");
  expect(formatCount(1800, "en-US")).toBe("1,800");
  expect(formatStepNumber(0)).toBe("01");
});

test("builds pricing card view fields from a pricing plan model", () => {
  const model = buildPricingPageModel({
    settings: { ...defaultProductSettings, marketing: { defaultBillingInterval: "annual" } },
    plansCatalog: billingCatalogFor(defaultProductSettings),
    workspaceUrl: "https://app.deckstudio.example",
  });
  const firstPlan = model.plans[0];
  expect(firstPlan).not.toBeUndefined();
  if (!firstPlan) return;

  const view = pricingCardView(firstPlan, true);
  expect(view.chooseLabel).toBe(`Choose ${firstPlan.label}`);
  expect(view.initialInterval).toBe(firstPlan.annual ? "annual" : "monthly");
  expect(view.recommendedAttr).toBe(firstPlan.recommended ? "true" : "false");
});

test("builds template card view and slide preview accessibility labels", () => {
  const card = templateCardView({
    ownerType: "catalog",
    visibility: "public",
    slug: "team-update",
    title: "Team Update",
    description: "Weekly progress deck",
    category: "Business",
    style: "Clean",
    useCase: "Status",
    featured: true,
    slides: [{ index: 0, title: "Cover", caption: "Intro slide" }],
  });
  expect(card.href).toBe("/templates/team-update");
  expect(card.thumbAlt).toBe("Team Update: Cover");
  expect(card.searchText).toContain("weekly progress deck");
  expect(SLIDE_PREVIEW_COPY.regionAriaLabel("Team Update")).toBe("Slide preview for Team Update");
  expect(SLIDE_PREVIEW_COPY.initialStatus(3)).toBe("Slide 1 of 3");
  expect(SLIDE_PREVIEW_COPY.slideStatus(1, 3)).toBe("Slide 2 of 3");
  expect(SLIDE_PREVIEW_COPY.exitFullscreen).toBe("Exit fullscreen");
  expect(formatTemplateFilterCount(0, 2)).toBe("No starter templates match your filters.");
  expect(formatTemplateFilterCount(1, 1)).toBe("Showing 1 starter template.");
  expect(formatTemplateFilterCount(2, 2)).toBe("Showing all 2 starter templates.");
  expect(formatTemplateFilterCount(1, 2)).toBe("Showing 1 of 2 starter templates.");
  expect(SLIDE_PREVIEW_COPY.thumbnailAriaLabel(1, "Agenda")).toBe("Show slide 2: Agenda");
});
