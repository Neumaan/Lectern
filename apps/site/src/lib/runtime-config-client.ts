import {
  APP_ROUTES,
  PUBLIC_SITE_ROUTE_METADATA,
  formatCopy,
  publicSiteRouteSchema,
  type PublicContent,
} from "@acme/config";
import { applyBranding } from "../components/runtime-branding.ts";
import {
  applyDocumentTitle,
  applyStarlightLabels,
  updateAriaLabel,
  updateDescription,
  updateLinkVisibility,
  updateLocalization,
  updateText,
} from "../components/runtime-copy.ts";
import { readRuntimeSettings } from "../components/runtime-settings.ts";

type MarketingPayload = NonNullable<PublicContent["marketing"]>;
type SearchMetadataOverride = MarketingPayload["searchMetadata"][number];

const COPY_UPDATED_EVENT = "site:copy-updated";

function currentPathname(): string {
  return window.location.pathname.replace(/\/+$/u, "") || APP_ROUTES.home;
}

function findSearchMetadata(
  marketing: MarketingPayload | undefined,
  pathname: string,
): SearchMetadataOverride | undefined {
  return marketing?.searchMetadata.find((entry) => entry.page === pathname);
}

function setTextIfChanged(node: Node | null, value: string): boolean {
  if (!node || node.textContent === value) return false;
  updateText(node, value);
  return true;
}

function applyTextSelector(selector: string, value: string): boolean {
  let changed = false;
  for (const element of document.querySelectorAll(selector)) {
    if (setTextIfChanged(element, value)) changed = true;
  }
  return changed;
}

function applyTextMap(selector: string, attribute: string, values: Readonly<Record<string, string>>) {
  for (const element of document.querySelectorAll(selector)) {
    const key = element.getAttribute(attribute);
    const value = key === null ? undefined : values[key];
    if (value !== undefined) updateText(element, value);
  }
}

function applyNavLabels(navigation: Readonly<Record<string, string>>) {
  for (const element of document.querySelectorAll("[data-config-nav-label]")) {
    const key = element.getAttribute("data-config-nav-label");
    const value = key === null ? undefined : navigation[key];
    if (value !== undefined) updateAriaLabel(element, value);
  }
}

function applyMarketingSections(sections: MarketingPayload["sections"]): boolean {
  let changed = false;
  for (const section of sections) {
    if (applyTextSelector(`[data-marketing-headline="${section.key}"]`, section.headline)) changed = true;
    const actionLabel = section.action?.label;
    if (actionLabel !== undefined && applyTextSelector(`[data-marketing-action="${section.key}"]`, actionLabel)) {
      changed = true;
    }
  }
  return changed;
}

function applyStoryCopy(storyCopy: MarketingPayload["storyCopy"]): boolean {
  let changed = false;
  for (const [key, text] of Object.entries(storyCopy)) {
    if (applyTextSelector(`[data-story-copy="${key}"]`, text)) changed = true;
  }
  return changed;
}

function applyStoryLabels(storyLabel: string): boolean {
  let changed = false;
  for (const element of document.querySelectorAll<HTMLElement>("[data-story-label]")) {
    const prefix = element.dataset["storyStepPrefix"];
    const nextLabel = prefix ? `${prefix} · ${storyLabel}` : storyLabel;
    if (setTextIfChanged(element, nextLabel)) changed = true;
  }
  return changed;
}

function applyMarketingContent(marketing: MarketingPayload) {
  const sectionsChanged = applyMarketingSections(marketing.sections);
  const storyChanged = applyStoryCopy(marketing.storyCopy);
  const labelsChanged = applyStoryLabels(marketing.storyLabel);
  const noticeChanged = applyTextSelector("[data-invitation-notice]", marketing.invitationNotice);
  const copyrightChanged = applyTextSelector("[data-marketing-copyright]", marketing.copyright);
  if (sectionsChanged || storyChanged || labelsChanged || noticeChanged || copyrightChanged) {
    document.dispatchEvent(new CustomEvent(COPY_UPDATED_EVENT));
  }
}

function applyNotFoundCopy(copy: Readonly<Record<string, string>>) {
  const heading = document.querySelector("main h1");
  if (heading?.textContent?.trim() !== "404") return;
  const notFoundBody = document.querySelector("main .sl-markdown-content p");
  const message = copy["notFoundSiteMessage"];
  if (message) updateText(notFoundBody, message);
}

function applyRouteMetadata(copy: Readonly<Record<string, string>>, marketing?: MarketingPayload) {
  const rawRoute = currentPathname();
  const metaOverride = findSearchMetadata(marketing, rawRoute);
  if (metaOverride) updateDescription(document, metaOverride.description);

  const parsedRoute = publicSiteRouteSchema.safeParse(rawRoute);
  if (!parsedRoute.success) {
    applyNotFoundCopy(copy);
    return;
  }
  const keys = PUBLIC_SITE_ROUTE_METADATA[parsedRoute.data];
  const hasMarketingHero = parsedRoute.data === APP_ROUTES.home && hasMarketingHeroOnHome(rawRoute);
  const nextTitle = copy[keys.titleKey];
  const nextDesc = copy[keys.descKey];
  if (!hasMarketingHero && nextTitle) updateText(document.querySelector("main h1"), nextTitle);
  if (!metaOverride && nextDesc) updateDescription(document, nextDesc);
}

function applyContent(content: PublicContent) {
  applyTextMap("[data-config-copy]", "data-config-copy", content.copy);
  applyTextMap("[data-config-nav]", "data-config-nav", content.navigation);
  applyTextMap("[data-config-ui-label]", "data-config-ui-label", content.uiLabels);
  applyNavLabels(content.navigation);
  applyStarlightLabels(document, {
    skipToContentLabel: content.navigation.skipToContentLabel,
    previous: content.uiLabels.previous,
    next: content.uiLabels.next,
  });
  if (content.marketing) applyMarketingContent(content.marketing);
  applyRouteMetadata(content.copy, content.marketing);
}

function applyFeatures(features: { helpPage: boolean }) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const target = URL.parse(link.href, window.location.origin);
    if (!target || target.origin !== window.location.origin) continue;
    const normalized = target.pathname.replace(/\/$/u, "") || APP_ROUTES.home;
    if (normalized !== APP_ROUTES.help) continue;
    updateLinkVisibility(link, features.helpPage);
  }
}

function hasMarketingHeroOnHome(pathname: string): boolean {
  return (
    pathname === APP_ROUTES.home &&
    document.querySelector('[data-marketing-headline="hero"], [data-story]') !== null
  );
}

function applyResolvedDocumentTitle(
  titleTemplate: string,
  metaOverride: SearchMetadataOverride | undefined,
  homeTitleFallback: string | undefined,
) {
  const appName = document.querySelector(".site-title span")?.textContent?.trim();
  const headingOverride =
    metaOverride?.title ?? (hasMarketingHeroOnHome(currentPathname()) ? homeTitleFallback : undefined);
  if (headingOverride && appName) {
    const nextTitle = formatCopy(titleTemplate, { heading: headingOverride, appName });
    if (document.title !== nextTitle) document.title = nextTitle;
    return;
  }
  applyDocumentTitle(document, titleTemplate);
}

export async function refreshRuntimeConfig(options: {
  apiOrigin: string;
  budget: { deadlineMs: number; maxAttempts: 1 };
  builtTitleTemplate: string;
}): Promise<void> {
  const { branding, content, features, localization } = await readRuntimeSettings({
    apiOrigin: options.apiOrigin,
    budget: options.budget,
    // Browser code has no `@acme/logger`, so each fallback goes to the page's error reporting (D-037).
    report: (error) => reportError(error),
  });
  if (localization) updateLocalization(document, localization);
  if (content) applyContent(content);
  if (features) applyFeatures(features);
  if (branding) applyBranding(document, branding);
  const titleTemplate = content ? content.copy.titleTemplate : options.builtTitleTemplate;
  const homeTitleFallback = content?.copy["homeTitle"];
  applyResolvedDocumentTitle(
    titleTemplate,
    findSearchMetadata(content?.marketing, currentPathname()),
    homeTitleFallback,
  );
}
