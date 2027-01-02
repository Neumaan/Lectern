import type { ExampleCategory, ExampleRecord } from "./examples-catalog.ts";
import type { PricingPlanCardView } from "./pricing-page.ts";
import type { StarterTemplateRecord } from "./templates-catalog.ts";

export const PUBLIC_ROUTES = {
  contact: "/contact",
  features: "/features",
  pricing: "/pricing",
  templates: "/templates",
  examples: "/examples",
} as const;

export const ARIA_BOOL = {
  true: "true",
  false: "false",
} as const;

export const HTML_ATTRS = {
  livePolite: "polite",
  empty: "",
  padZero: "0",
  intervalMonthly: "monthly",
  intervalAnnual: "annual",
  filterCategory: "category",
  filterStyle: "style",
  filterUseCase: "useCase",
} as const;

export const PAGE_IDS = {
  directSupport: "direct-support-heading",
  helpTopics: "help-topics-heading",
  reportChecklist: "report-checklist-heading",
  howItWorks: "how-it-works-heading",
  capabilities: "capabilities-heading",
  featuresCta: "features-cta-heading",
  sharedFeatures: "shared-features-heading",
  creditPacks: "credit-packs-heading",
  buyerCountries: "buyer-countries-heading",
  templatesEmpty: "templates-empty-heading",
  examplesEmpty: "examples-empty-heading",
  exampleBrief: "example-brief-heading",
} as const;

export function titleWithApp(title: string, appName: string): string {
  return `${title} — ${appName}`;
}

export function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatStepNumber(index: number): string {
  return String(index + 1).padStart(2, HTML_ATTRS.padZero);
}

export const CONTACT_PAGE_COPY = {
  directSupportHeading: "Direct support",
  emailButtonLabel: (email: string) => `Email ${email}`,
  browseTopicsHeading: "Browse help by topic",
} as const;

export const FEATURES_PAGE_COPY = {
  title: "Features",
  heading: "Features",
  viewPricing: "View pricing",
  walkthroughNote:
    "Illustrative walkthrough showing the intended flow from brief to deck. Enabled workspace capabilities appear below.",
  capabilitiesHeading: "Enabled capabilities",
  artifactTypesHeading: "Available artifact types",
  learnMore: "Learn more",
  ctaHeading: "Ready to start?",
  comparePlans: "Compare plans",
} as const;

export function pricingPageCopy(appName: string) {
  return {
    title: "Pricing",
    fallbackDescription: `Compare monthly and annual plans, monthly credits, credit packs, and tax terms for ${appName}.`,
    heading: "Pricing",
    lead: "Every plan includes the same features. Choose a plan for its monthly credit grant, and switch billing intervals anytime.",
    billingIntervalAriaLabel: "Billing interval",
    monthlyLabel: "Monthly",
    annualLabel: "Annual",
    newSalesPausedNotice:
      "New plan purchases are currently paused. Existing subscribers keep access according to their subscription terms.",
    plansAriaLabel: "Plans",
    recommendedBadge: "Recommended",
    creditsPerMonthLabel: "credits per month",
    sharedFeaturesHeading: "Included with every plan",
    creditPacksHeading: "Credit packs",
    creditsLabel: "credits",
    packValidity: (days: number) => `Valid for ${days} days from purchase date.`,
    buyerCountriesHeading: "Available buyer countries",
    buyerCountriesLead: "New purchases are available to customers billing from the following countries.",
  };
}

type PricingCardViewModel = {
  readonly recommendedAttr: "true" | "false";
  readonly initialInterval: "monthly" | "annual";
  readonly monthlyPrice: string;
  readonly monthlyTax: string;
  readonly annualPrice: string;
  readonly annualMonthlyEquiv: string;
  readonly annualSavings: string;
  readonly annualSavingsPercentAttr: string;
  readonly annualTax: string;
  readonly initialPrice: string;
  readonly initialFrequency: string;
  readonly initialTax: string;
  readonly showAnnualComparison: boolean;
  readonly annualDetailText: string;
  readonly showSavings: boolean;
  readonly savingsText: string;
  readonly chooseLabel: string;
};

function resolveInitialInterval(plan: PricingPlanCardView, defaultIsAnnual: boolean): "monthly" | "annual" {
  if (defaultIsAnnual && plan.annual) return "annual";
  return plan.monthly ? "monthly" : "annual";
}

function initialPriceText(plan: PricingPlanCardView, interval: "monthly" | "annual"): string {
  if (interval === "monthly") return plan.monthly?.priceFormatted ?? "";
  return plan.monthly && plan.annualSavings?.monthlyEquivalentFormatted
    ? plan.annualSavings.monthlyEquivalentFormatted
    : (plan.annual?.priceFormatted ?? "");
}

function initialFrequencyText(plan: PricingPlanCardView, interval: "monthly" | "annual"): string {
  if (interval === "monthly") return "per month";
  return plan.monthly ? "per month, billed annually" : "per year";
}

function intervalFields(interval: PricingPlanCardView["monthly"]) {
  return {
    price: interval?.priceFormatted ?? "",
    tax: interval?.taxLabel ?? "",
  };
}

function savingsFields(plan: PricingPlanCardView, showAnnualComparison: boolean) {
  const annualSavings = plan.annualSavings;
  const percent = annualSavings ? annualSavings.savingsPercent : 0;
  const savings = annualSavings ? annualSavings.savingsFormatted : "";
  const showSavings = showAnnualComparison && percent > 0;
  return {
    monthlyEquiv: annualSavings ? annualSavings.monthlyEquivalentFormatted : "",
    savings,
    percentAttr: String(percent),
    showSavings,
    savingsText: showSavings ? `Save ${savings} (${percent}%)` : "",
  };
}

export function pricingCardView(plan: PricingPlanCardView, defaultIsAnnual: boolean): PricingCardViewModel {
  const initialInterval = resolveInitialInterval(plan, defaultIsAnnual);
  const monthly = intervalFields(plan.monthly);
  const annual = intervalFields(plan.annual);
  const showAnnualComparison = plan.annual !== null && plan.monthly !== null;
  const savings = savingsFields(plan, showAnnualComparison);

  return {
    recommendedAttr: plan.recommended ? ARIA_BOOL.true : ARIA_BOOL.false,
    initialInterval,
    monthlyPrice: monthly.price,
    monthlyTax: monthly.tax,
    annualPrice: annual.price,
    annualMonthlyEquiv: savings.monthlyEquiv,
    annualSavings: savings.savings,
    annualSavingsPercentAttr: savings.percentAttr,
    annualTax: annual.tax,
    initialPrice: initialPriceText(plan, initialInterval),
    initialFrequency: initialFrequencyText(plan, initialInterval),
    initialTax: initialInterval === "annual" ? annual.tax : monthly.tax,
    showAnnualComparison,
    annualDetailText: showAnnualComparison ? `Billed annually at ${annual.price}` : "",
    showSavings: savings.showSavings,
    savingsText: savings.savingsText,
    chooseLabel: `Choose ${plan.label}`,
  };
}

export function templatesPageCopy(appName: string) {
  return {
    title: "Starter templates",
    fallbackDescription: `Preview public starter templates provided by ${appName}. Customer-created templates remain private.`,
    heading: "Starter templates",
    lead: `Preview public starter templates provided by ${appName}. Any template you create stays private to your account.`,
    emptyHeading: "Starter templates are coming soon",
    emptyBody: `Public starter templates will be published here once the starter template catalog is ready. In the meantime, explore how ${appName} works or compare plans.`,
    backHome: "Back to home",
    viewPricing: "View pricing",
    filterAriaLabel: "Filter starter templates",
    searchLabel: "Search templates",
    categoryLabel: "Category",
    allCategories: "All categories",
    styleLabel: "Style",
    allStyles: "All styles",
    useCaseLabel: "Use case",
    allUseCases: "All use cases",
    resetFilters: "Reset filters",
    showingAllCount: (total: number) => `Showing all ${total} starter templates.`,
    emptyResults:
      "No starter templates match those filters. Try clearing your search or selecting different options.",
    detailTitle: (title: string) => `${title} — Starter template — ${appName}`,
    breadcrumbAriaLabel: "Breadcrumb",
    backToTemplates: "Back to starter templates",
    useTemplate: "Use this template",
  };
}

export function templateCardView(template: StarterTemplateRecord) {
  const firstSlide = template.slides[0];
  return {
    href: `${PUBLIC_ROUTES.templates}/${encodeURIComponent(template.slug)}`,
    firstSlideTitle: firstSlide ? firstSlide.title : template.title,
    firstSlideImageUrl: firstSlide?.imageUrl,
    thumbAlt: firstSlide ? `${template.title}: ${firstSlide.title}` : template.title,
    searchText: [template.title, template.description, template.category, template.style, template.useCase]
      .join(" ")
      .toLowerCase(),
  };
}

export function examplesPageCopy(appName: string) {
  return {
    title: "Examples",
    fallbackDescription: `Explore finished example decks made by ${appName} and reuse any brief as a starting point.`,
    heading: "Examples",
    lead: `Finished sample decks made by ${appName}. Each example includes its brief so you can start something similar in your workspace.`,
    clearSelection: "Clear selection",
    backHome: "Back to home",
    emptyHeading: "Examples are coming soon",
    emptyBody: `Real ${appName} example decks will be published here soon. Until then, review how ${appName} works on the homepage or check plan pricing.`,
    viewPricing: "View pricing",
    detailTitle: (title: string) => `${title} — Example — ${appName}`,
    breadcrumbAriaLabel: "Breadcrumb",
    backToExamples: "Back to examples",
    createSimilar: "Create something similar",
    briefHeading: "Brief preview",
    briefNote: "Review or adapt this brief before starting a new deck in your workspace.",
    briefLabel: "Editable brief preview",
  };
}

export function exampleCardView(example: ExampleRecord, categoryLabels: ReadonlyMap<ExampleCategory, string>) {
  const firstSlide = example.slides[0];
  return {
    href: `${PUBLIC_ROUTES.examples}/${encodeURIComponent(example.slug)}`,
    categoryLabel: categoryLabels.get(example.category) ?? example.category,
    firstSlideTitle: firstSlide ? firstSlide.title : example.title,
    firstSlideImageUrl: firstSlide?.imageUrl,
    thumbAlt: firstSlide ? `${example.title}: ${firstSlide.title}` : example.title,
  };
}

export function formatTemplateFilterCount(visible: number, total: number): string {
  if (visible === 0) return "No starter templates match your filters.";
  if (total === 1) return "Showing 1 starter template.";
  if (visible === total) return `Showing all ${total} starter templates.`;
  return `Showing ${visible} of ${total} starter templates.`;
}

export const SLIDE_PREVIEW_COPY = {
  regionAriaLabel: (title: string) => `Slide preview for ${title}`,
  slideStatus: (index: number, total: number) => `Slide ${index + 1} of ${total}`,
  initialStatus: (total: number) => `Slide 1 of ${total}`,
  previousSlide: "Previous slide",
  nextSlide: "Next slide",
  fullscreen: "Fullscreen",
  exitFullscreen: "Exit fullscreen",
  thumbnailsAriaLabel: "Slide thumbnails",
  slideNumberLabel: (index: number) => `Slide ${index + 1}`,
  slideAlt: (title: string, caption: string) => `${title}: ${caption}`,
  thumbnailAriaLabel: (index: number, title: string) => `Show slide ${index + 1}: ${title}`,
  thumbnailText: (index: number, title: string) => `${index + 1}. ${title}`,
} as const;
