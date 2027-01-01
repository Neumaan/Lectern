import { APP_ROUTES, PUBLIC_SITE_ROUTE_METADATA, publicSiteRouteSchema } from "@acme/config";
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

function applyNotFoundCopy(copy: Readonly<Record<string, string>>) {
  const heading = document.querySelector("main h1");
  if (heading?.textContent?.trim() !== "404") return;
  const notFoundBody = document.querySelector("main .sl-markdown-content p");
  const message = copy["notFoundSiteMessage"];
  if (message) updateText(notFoundBody, message);
}

function applyRouteMetadata(copy: Readonly<Record<string, string>>) {
  const rawRoute = window.location.pathname.replace(/\/$/u, "") || APP_ROUTES.home;
  const parsedRoute = publicSiteRouteSchema.safeParse(rawRoute);
  if (!parsedRoute.success) {
    applyNotFoundCopy(copy);
    return;
  }
  const keys = PUBLIC_SITE_ROUTE_METADATA[parsedRoute.data];
  const nextTitle = copy[keys.titleKey];
  const nextDesc = copy[keys.descKey];
  if (nextTitle) updateText(document.querySelector("main h1"), nextTitle);
  if (nextDesc) updateDescription(document, nextDesc);
}

function applyContent(content: {
  navigation: Record<string, string> & { skipToContentLabel: string };
  copy: Record<string, string>;
  uiLabels: Record<string, string> & { previous: string; next: string };
}) {
  applyTextMap("[data-config-copy]", "data-config-copy", content.copy);
  applyTextMap("[data-config-nav]", "data-config-nav", content.navigation);
  applyTextMap("[data-config-ui-label]", "data-config-ui-label", content.uiLabels);
  applyNavLabels(content.navigation);
  applyStarlightLabels(document, {
    skipToContentLabel: content.navigation.skipToContentLabel,
    previous: content.uiLabels.previous,
    next: content.uiLabels.next,
  });
  applyRouteMetadata(content.copy);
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
  applyDocumentTitle(document, content ? content.copy.titleTemplate : options.builtTitleTemplate);
}
