// @vitest-environment jsdom
import { expect, test } from "vitest";
import { requireEl } from "./dom-test-utils.ts";
import { initPricingToggle } from "./pricing-client.ts";

function renderPlanCard(name: string, attrs: string): string {
  return `
    <article data-plan-card="${name}" ${attrs}>
      <span data-plan-price></span>
      <small data-plan-frequency></small>
      <small data-plan-annual-detail hidden></small>
      <small data-plan-savings hidden></small>
      <small data-plan-tax></small>
      <a data-plan-choice href="https://app.example.test/onboarding/choose?plan=${name}&interval=monthly">Choose</a>
    </article>
  `;
}

test("carries the displayed interval to the workspace handoff", () => {
  const root = renderPricingDom();
  const cleanup = initPricingToggle(root);
  requireEl<HTMLButtonElement>(root, '[data-billing-toggle="annual"]').click();
  const action = requireEl<HTMLAnchorElement>(root, '[data-plan-card="starter"] [data-plan-choice]');
  expect(new URL(action.href).searchParams.get("interval")).toBe("annual");
  requireEl<HTMLButtonElement>(root, '[data-billing-toggle="monthly"]').click();
  expect(new URL(action.href).searchParams.get("interval")).toBe("monthly");
  cleanup();
});

function renderPricingDom(initialInterval: "monthly" | "annual" = "monthly"): HTMLElement {
  const container = document.createElement("div");
  const starterAttrs = [
    'data-monthly-price="$15.00"',
    'data-monthly-tax="Tax excluded"',
    'data-annual-price="$144.00"',
    'data-annual-monthly-equiv="$12.00"',
    'data-annual-savings="$36.00"',
    'data-annual-savings-percent="20"',
    'data-annual-tax="Tax included"',
  ].join(" ");
  const annualOnlyAttrs = [
    'data-monthly-price=""',
    'data-monthly-tax=""',
    'data-annual-price="$500.00"',
    'data-annual-monthly-equiv=""',
    'data-annual-savings=""',
    'data-annual-savings-percent="0"',
    'data-annual-tax="Tax included"',
  ].join(" ");
  container.innerHTML = `
    <section data-pricing-root data-billing-interval="${initialInterval}">
      <button type="button" data-billing-toggle="monthly" aria-pressed="true">Monthly</button>
      <button type="button" data-billing-toggle="annual" aria-pressed="false">Annual</button>
      ${renderPlanCard("starter", starterAttrs)}
      ${renderPlanCard("annual-only", annualOnlyAttrs)}
    </section>
  `;
  return container;
}

function readCardState(card: HTMLElement) {
  return {
    activeInterval: card.dataset["activeInterval"],
    price: requireEl(card, "[data-plan-price]").textContent,
    frequency: requireEl(card, "[data-plan-frequency]").textContent,
    annualDetail: requireEl(card, "[data-plan-annual-detail]").textContent,
    savings: requireEl(card, "[data-plan-savings]").textContent,
    savingsHidden: requireEl<HTMLElement>(card, "[data-plan-savings]").hidden,
    tax: requireEl(card, "[data-plan-tax]").textContent,
  };
}

test("initializes pricing toggle state on monthly billing", () => {
  const root = renderPricingDom("monthly");
  const cleanup = initPricingToggle(root);

  expect(requireEl<HTMLElement>(root, "[data-pricing-root]").dataset["pricingEnhanced"]).toBe("true");
  expect(requireEl(root, '[data-billing-toggle="monthly"]').getAttribute("aria-pressed")).toBe("true");
  expect(requireEl(root, '[data-billing-toggle="annual"]').getAttribute("aria-pressed")).toBe("false");
  expect(readCardState(requireEl<HTMLElement>(root, '[data-plan-card="starter"]'))).toMatchObject({
    price: "$15.00",
    tax: "Tax excluded",
    savingsHidden: true,
  });

  cleanup();
});

test("switches displayed values to annual billing from data attributes", () => {
  const root = renderPricingDom("monthly");
  const cleanup = initPricingToggle(root);

  requireEl<HTMLButtonElement>(root, '[data-billing-toggle="annual"]').click();

  expect(requireEl<HTMLElement>(root, "[data-pricing-root]").dataset["billingInterval"]).toBe("annual");
  expect(requireEl(root, '[data-billing-toggle="monthly"]').getAttribute("aria-pressed")).toBe("false");
  expect(requireEl(root, '[data-billing-toggle="annual"]').getAttribute("aria-pressed")).toBe("true");
  expect(readCardState(requireEl<HTMLElement>(root, '[data-plan-card="starter"]'))).toEqual({
    activeInterval: "annual",
    price: "$12.00",
    frequency: "per month, billed annually",
    annualDetail: "Billed annually at $144.00",
    savings: "Save $36.00 (20%)",
    savingsHidden: false,
    tax: "Tax included",
  });

  cleanup();
});

test("keeps annual-only cards on annual pricing and stops updating after cleanup", () => {
  const root = renderPricingDom("annual");
  const cleanup = initPricingToggle(root);
  const annualOnly = requireEl<HTMLElement>(root, '[data-plan-card="annual-only"]');

  expect(readCardState(annualOnly)).toMatchObject({
    price: "$500.00",
    frequency: "per year",
    savingsHidden: true,
    tax: "Tax included",
  });

  cleanup();
  requireEl<HTMLButtonElement>(root, '[data-billing-toggle="monthly"]').click();
  expect(annualOnly.dataset["activeInterval"]).toBe("annual");
});
