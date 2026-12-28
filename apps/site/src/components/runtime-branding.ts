import { applyAuthorshipTheme, type AuthorshipTheme } from "@acme/config";
import { updateAttribute, updateText } from "./runtime-copy.ts";

type PublishedBranding = { appName: string; faviconUrl: string; theme?: AuthorshipTheme | undefined };

function applyFavicon(document: Document, faviconUrl: string) {
  const icon = document.querySelector('link[rel~="icon"]');
  if (!icon || icon.getAttribute("href") === faviconUrl) return;
  icon.setAttribute("href", faviconUrl);
  // The built type names the built icon's format, so the browser detects the published icon's format itself.
  icon.removeAttribute("type");
}

/**
 * Applies the published product name, favicon and theme over the ones the build rendered. `applyDocumentTitle`
 * then titles the page with the product name shown.
 */
export function applyBranding(document: Document, branding: PublishedBranding) {
  if (branding.theme) applyAuthorshipTheme(branding.theme, document.documentElement.style);
  applyFavicon(document, branding.faviconUrl);
  updateText(document.querySelector(".site-title span"), branding.appName);
  updateAttribute(document.querySelector('meta[property="og:site_name"]'), "content", branding.appName);
}
