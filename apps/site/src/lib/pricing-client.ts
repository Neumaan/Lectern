/**
 * Progressive-enhancement toggle for the /pricing billing interval control.
 * Reads only server-rendered `data-*` attributes: zero network calls, zero invented numbers.
 */

type BillingIntervalChoice = "monthly" | "annual";

const DEFAULT_MONTHLY_FREQUENCY = "per month";
const DEFAULT_ANNUAL_FREQUENCY = "per month, billed annually";
const DEFAULT_ANNUAL_ONLY_FREQUENCY = "per year";

type CardPricing = {
  readonly monthlyPrice: string;
  readonly monthlyTax: string;
  readonly annualPrice: string;
  readonly annualMonthlyEquiv: string;
  readonly annualSavings: string;
  readonly annualSavingsPercent: number;
  readonly annualTax: string;
};

function isBillingInterval(value: string | undefined): value is BillingIntervalChoice {
  return value === "monthly" || value === "annual";
}

function setText(root: Element, selector: string, text: string): void {
  const target = root.querySelector<HTMLElement>(selector);
  if (target) target.textContent = text;
}

function setHiddenText(root: Element, selector: string, text: string): void {
  const target = root.querySelector<HTMLElement>(selector);
  if (!target) return;
  target.textContent = text;
  target.hidden = text.length === 0;
}

function readCardPricing(card: HTMLElement): CardPricing {
  return {
    monthlyPrice: card.dataset["monthlyPrice"] ?? "",
    monthlyTax: card.dataset["monthlyTax"] ?? "",
    annualPrice: card.dataset["annualPrice"] ?? "",
    annualMonthlyEquiv: card.dataset["annualMonthlyEquiv"] ?? "",
    annualSavings: card.dataset["annualSavings"] ?? "",
    annualSavingsPercent: Number(card.dataset["annualSavingsPercent"] ?? "0"),
    annualTax: card.dataset["annualTax"] ?? "",
  };
}

function applyAnnualInterval(card: HTMLElement, data: CardPricing): void {
  const hasMonthlyEquiv = data.monthlyPrice.length > 0 && data.annualMonthlyEquiv.length > 0;
  setText(card, "[data-plan-price]", hasMonthlyEquiv ? data.annualMonthlyEquiv : data.annualPrice);
  setText(
    card,
    "[data-plan-frequency]",
    hasMonthlyEquiv ? DEFAULT_ANNUAL_FREQUENCY : DEFAULT_ANNUAL_ONLY_FREQUENCY,
  );
  setHiddenText(
    card,
    "[data-plan-annual-detail]",
    hasMonthlyEquiv ? `Billed annually at ${data.annualPrice}` : "",
  );
  const showSavings =
    data.annualSavings.length > 0 && Number.isFinite(data.annualSavingsPercent) && data.annualSavingsPercent > 0;
  const savingsText = showSavings ? `Save ${data.annualSavings} (${data.annualSavingsPercent}%)` : "";
  setHiddenText(card, "[data-plan-savings]", savingsText);
  setText(card, "[data-plan-tax]", data.annualTax);
  card.dataset["activeInterval"] = "annual";
}

function applySimpleInterval(
  card: HTMLElement,
  interval: BillingIntervalChoice,
  price: string,
  tax: string,
): void {
  const frequency = interval === "monthly" ? DEFAULT_MONTHLY_FREQUENCY : DEFAULT_ANNUAL_ONLY_FREQUENCY;
  setText(card, "[data-plan-price]", price);
  setText(card, "[data-plan-frequency]", frequency);
  setHiddenText(card, "[data-plan-annual-detail]", "");
  setHiddenText(card, "[data-plan-savings]", "");
  setText(card, "[data-plan-tax]", tax);
  card.dataset["activeInterval"] = interval;
}

function applyCardInterval(card: HTMLElement, interval: BillingIntervalChoice): void {
  const data = readCardPricing(card);
  const hasMonthly = data.monthlyPrice.length > 0;
  const hasAnnual = data.annualPrice.length > 0;

  if (interval === "annual" && hasAnnual) {
    applyAnnualInterval(card, data);
    return;
  }
  if (hasMonthly) {
    applySimpleInterval(card, "monthly", data.monthlyPrice, data.monthlyTax);
    return;
  }
  if (hasAnnual) {
    applySimpleInterval(card, "annual", data.annualPrice, data.annualTax);
  }
}

function updateToggleState(
  pricingRoot: HTMLElement,
  buttons: readonly HTMLButtonElement[],
  cards: readonly HTMLElement[],
  interval: BillingIntervalChoice,
): void {
  pricingRoot.dataset["billingInterval"] = interval;
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset["billingToggle"] === interval));
  }
  for (const card of cards) {
    applyCardInterval(card, interval);
    const action = card.querySelector<HTMLAnchorElement>("[data-plan-choice]");
    if (action) {
      const href = new URL(action.href);
      href.searchParams.set("interval", card.dataset["activeInterval"] ?? interval);
      action.href = href.href;
    }
  }
}

export function initPricingToggle(root: Document | HTMLElement = document): () => void {
  const pricingRoot = root.querySelector<HTMLElement>("[data-pricing-root]");
  if (!pricingRoot) return () => {};

  const buttons = [...pricingRoot.querySelectorAll<HTMLButtonElement>("[data-billing-toggle]")];
  const cards = [...pricingRoot.querySelectorAll<HTMLElement>("[data-plan-card]")];
  if (buttons.length === 0 || cards.length === 0) return () => {};

  const controller = new AbortController();
  const apply = (interval: BillingIntervalChoice) => updateToggleState(pricingRoot, buttons, cards, interval);

  for (const button of buttons) {
    button.addEventListener(
      "click",
      () => {
        const value = button.dataset["billingToggle"];
        if (isBillingInterval(value)) apply(value);
      },
      { signal: controller.signal },
    );
  }

  const initialRaw = pricingRoot.dataset["billingInterval"];
  pricingRoot.dataset["pricingEnhanced"] = "true";
  apply(isBillingInterval(initialRaw) ? initialRaw : "monthly");

  return () => {
    controller.abort();
  };
}
