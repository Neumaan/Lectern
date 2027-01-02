import {
  APP_ROUTES,
  marketingSettingsFor,
  projectPublicFeatures,
  type ProductSettings,
  type PublicFeatures,
} from "@acme/config";

type HowItWorksStep = {
  readonly key: "outline" | "slides" | "room" | "files";
  readonly title: string;
  readonly body: string;
};

type FeatureCapabilityCard = {
  readonly key: keyof PublicFeatures;
  readonly title: string;
  readonly description: string;
  readonly href?: string | undefined;
  readonly linkLabel?: string | undefined;
};

type FeatureArtifactType = {
  readonly key: string;
  readonly label: string;
};

export type FeaturesPageModel = {
  readonly storyLabel: string;
  readonly walkthroughBadge: string;
  readonly howItWorks: {
    readonly headline: string;
    readonly steps: readonly HowItWorksStep[];
  };
  readonly capabilities: readonly FeatureCapabilityCard[];
  readonly availableArtifactTypes: readonly FeatureArtifactType[];
};

export type BuildFeaturesPageInput = {
  readonly settings: ProductSettings;
  readonly features?: PublicFeatures | undefined;
};

const CAPABILITY_DEFINITIONS: readonly FeatureCapabilityCard[] = [
  {
    key: "artifactCatalog",
    title: "Artifact catalog",
    description: "Browse available artifact types configured for your workspace.",
  },
  {
    key: "themeSync",
    title: "Workspace theme",
    description: "Keeps your visual appearance aligned between the public site and workspace.",
  },
  {
    key: "emailCodeSignIn",
    title: "Email code sign-in",
    description: "Sign in with a one-time verification code sent to your email address.",
  },
  {
    key: "googleSignIn",
    title: "Google sign-in",
    description: "Sign in using your Google account.",
  },
  {
    key: "helpPage",
    title: "Help center",
    description: "Read guides covering account access, plans, credits, payments, and cancellation.",
    href: APP_ROUTES.help,
    linkLabel: "Browse help guides",
  },
  {
    key: "publicSiteLink",
    title: "Public site link",
    description: "Return directly from the workspace to the public site.",
    href: APP_ROUTES.home,
    linkLabel: "Visit the public site",
  },
];

export function buildFeaturesPageModel({ settings, features }: BuildFeaturesPageInput): FeaturesPageModel {
  const activeFeatures = features ?? projectPublicFeatures(settings);
  const marketing = marketingSettingsFor(settings);
  const howItWorksSection = marketing.sections.find((section) => section.key === "how-it-works");

  const steps: readonly HowItWorksStep[] = [
    { key: "outline", title: "Outline", body: marketing.storyCopy.outline },
    { key: "slides", title: "Slides", body: marketing.storyCopy.slides },
    { key: "room", title: "Present", body: marketing.storyCopy.room },
    { key: "files", title: "Files", body: marketing.storyCopy.files },
  ];

  const capabilities = CAPABILITY_DEFINITIONS.filter((capability) => activeFeatures[capability.key]);
  const availableArtifactTypes: readonly FeatureArtifactType[] = activeFeatures.artifactCatalog
    ? settings.artifactTypes.filter((item) => item.available).map(({ key, label }) => ({ key, label }))
    : [];

  return {
    storyLabel: marketing.storyLabel,
    walkthroughBadge: marketing.storyLabel,
    howItWorks: {
      headline: howItWorksSection?.headline ?? "How it works",
      steps,
    },
    capabilities,
    availableArtifactTypes,
  };
}
