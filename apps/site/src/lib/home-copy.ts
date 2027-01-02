import { APP_ROUTES } from "@acme/config";
import type { PricingPageModel } from "./pricing-page.ts";
import { buildFaqPageJsonLd, buildSoftwareApplicationJsonLd, buildWebSiteJsonLd } from "./seo.ts";

export const SECTION_KEYS = {
  hero: "hero",
  walkthrough: "walkthrough",
  howItWorks: "how-it-works",
  capabilities: "capabilities",
  templates: "templates",
  examples: "examples",
  pricing: "pricing",
  faq: "faq",
  signup: "signup",
  footer: "footer",
} as const;

export const HOME_ROUTES = {
  features: "/features",
  pricing: "/pricing",
  help: APP_ROUTES.help,
  templates: "/templates",
  examples: "/examples",
} as const;

export const DEFAULT_THEME_LOOK_ID = "Morning" as const;
export const ANNUAL_BILLING_INTERVAL = "annual" as const;
const USD_CURRENCY_CODE = "USD" as const;

export const SLIDE_STYLE_VARS = {
  bg: "--slide-bg",
  fg: "--slide-fg",
  accent: "--slide-accent",
  hand: "--slide-hand",
} as const;

export const HOME_FALLBACK_HEADLINES = {
  hero: "Write one paragraph. Leave with the deck.",
  walkthrough: "From brief to files",
  slidesStep: "Then the slides.",
  roomStep: "Ready for the room.",
} as const;

export const HOME_UI_COPY = {
  aiTagLabel: "AI",
  versionSavedLabel: "Version saved",
  guestInitial: "M",
  howItWorksLead: "A clear, reviewable path from a plain paragraph to a finished deck.",
  exploreFeaturesLink: "Explore features",
  readHelpGuideLink: "Read the help guide",
  capabilitiesLead: "Pick a look for the sample slide below without changing your light or dark site mode.",
  themeDialLabel: "Sample deck themes",
  pricingLead:
    "Every plan includes the same features. Choose the monthly credit amount that fits how often you build.",
  recommendedLabel: "Recommended",
  missingPriceSymbol: "—",
  taxExcludedFallback: "Tax excluded",
  seeAllPricingLink: "See monthly, annual, and credit packs",
  pricePerYear: "per year",
  pricePerMonth: "per month",
} as const;

export type HomeStepCopy = {
  readonly number: string;
  readonly title: string;
  readonly description: string;
};

export type HomeCapabilityCopy = {
  readonly title: string;
  readonly description: string;
};

export type HomeFaqItem = {
  readonly question: string;
  readonly answer: string;
};

export function buildHowItWorksSteps(appName: string): readonly HomeStepCopy[] {
  return [
    {
      number: "01",
      title: "Write a brief",
      description: "Describe the topic, audience, and decision you need in one plain paragraph.",
    },
    {
      number: "02",
      title: "Approve the outline",
      description: `Review every sentence in order and see which items ${appName} marks as AI before building slides.`,
    },
    {
      number: "03",
      title: "Present or export",
      description: "Keep versions saved, present from the browser, and take your deck with you as a file.",
    },
  ];
}

export const HOME_CAPABILITIES: readonly HomeCapabilityCopy[] = [
  {
    title: "Brief to outline",
    description: "Start from a plain paragraph. Edit or reorder every sentence before any slide is built.",
  },
  {
    title: "Clear authorship",
    description: "Your words stay yours. Anything drafted or drawn by AI is tagged so you can tell at a glance.",
  },
  {
    title: "Separate look and content",
    description: "Switch between deck themes without rewriting a single headline or breaking your argument.",
  },
  {
    title: "Built for sharing",
    description:
      "Keep versions saved, present from the browser, and share or export your work when you are ready.",
  },
];

export function buildHomeFaqItems(appName: string): readonly HomeFaqItem[] {
  return [
    {
      question: `How does ${appName} turn a paragraph into a deck?`,
      answer: `You start by writing a plain brief. ${appName} proposes an outline in your own words, tags any AI-sourced suggestions, and waits for your approval before building slides.`,
    },
    {
      question: "How do plans and credits work?",
      answer:
        "Every plan includes the same features. You pick a plan based on how many monthly credits you need for billable AI work, and every price clearly states whether tax is included or excluded.",
    },
    {
      question: "How do I get access right now?",
      answer: `${appName} is open by invitation. If you already have an invitation, sign in with your invited email address to open your workspace.`,
    },
    {
      question: "Can I export PowerPoint, PDF, PNG, and HTML today?",
      answer:
        "Slide creation, browser presenting, and file exports are rolling out step by step as the workspace expands. The sample walkthrough on this page shows the full intended flow; check the changelog and help center for what is live right now.",
    },
    {
      question: "Who owns my words and how is my data stored?",
      answer:
        "Your writing remains yours, and existing work stays available to view, delete, or revoke even without paid access. Details will be published in our legal documents before public launch.",
    },
  ];
}

export function templateHref(slug: string): string {
  return `${HOME_ROUTES.templates}/${slug}`;
}

export function exampleHref(slug: string): string {
  return `${HOME_ROUTES.examples}/${slug}`;
}

export function formatStepNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

export function formatSlideMeta(pictureLabel: string, source: string, isAiSource: boolean): string {
  return `${pictureLabel} · ${isAiSource ? `${HOME_UI_COPY.aiTagLabel}: ${source}` : source}`;
}

export function formatIntervalText(intervalMonths: number | undefined): string {
  return intervalMonths === 12 ? HOME_UI_COPY.pricePerYear : HOME_UI_COPY.pricePerMonth;
}

export function formatCreditsLabel(credits: number, locale: string): string {
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(credits);
  return `${formatted} credits per month`;
}

export function formatPlanChoiceLabel(label: string): string {
  return `Choose ${label}`;
}

export function formatStoryBadgePrefix(stepLabel: string): string {
  return `${stepLabel} · `;
}

export function signupHeadingClass(headline: string, footerHeadline: string): string {
  return headline === footerHeadline ? "sr-only" : "site-section-title";
}

export function formatStoryBadge(stepLabel: string, storyLabel: string): string {
  return `${formatStoryBadgePrefix(stepLabel)}${storyLabel}`;
}

export function formatTaxIntervalMeta(intervalMonths: number | undefined, taxLabel: string | undefined): string {
  return `${formatIntervalText(intervalMonths)} · ${taxLabel ?? HOME_UI_COPY.taxExcludedFallback}`;
}

export function buildHomeJsonLd(input: {
  readonly appName: string;
  readonly description: string;
  readonly canonicalUrl: string;
  readonly pricingModel: PricingPageModel;
  readonly faqItems: readonly HomeFaqItem[];
}): readonly Record<string, unknown>[] {
  const offers = input.pricingModel.plans.flatMap((plan) =>
    plan.monthly
      ? [
          {
            name: plan.label,
            price: (plan.monthly.usdCents / 100).toFixed(2),
            priceCurrency: USD_CURRENCY_CODE,
          },
        ]
      : [],
  );
  return [
    buildWebSiteJsonLd({ name: input.appName, description: input.description, url: input.canonicalUrl }),
    buildSoftwareApplicationJsonLd({
      name: input.appName,
      description: input.description,
      url: input.canonicalUrl,
      offers,
    }),
    buildFaqPageJsonLd(input.faqItems),
  ];
}
