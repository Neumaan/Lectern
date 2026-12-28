import { formatCopy } from "@acme/config";

export function updateText(node: Node | null, value: string) {
  if (node && node.textContent !== value) node.textContent = value;
}

export function updateAttribute(element: Element | null, name: string, value: string) {
  if (element && element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/** Sets an element's accessible name, writing only when it changes. */
export function updateAriaLabel(element: Element | null, value: string) {
  updateAttribute(element, "aria-label", value);
}

/** Sets the page description, writing only when it changes. */
export function updateDescription(document: Document, value: string) {
  updateAttribute(document.querySelector('meta[name="description"]'), "content", value);
}

/** Sets the page language and direction, writing only what changes. */
export function updateLocalization(
  document: Document,
  localization: { locale: string; direction: "ltr" | "rtl" },
) {
  updateAttribute(document.documentElement, "lang", localization.locale);
  updateAttribute(document.documentElement, "dir", localization.direction);
}

/** Shows or hides a link, writing only what changes. */
export function updateLinkVisibility(link: HTMLElement, visible: boolean) {
  if (link.hidden === visible) link.hidden = !visible;
  const display = visible ? "" : "none";
  if (link.style.display !== display) link.style.display = display;
}

/**
 * Titles the page with the copy's title template, filled with the heading and product name the page shows
 * once the published settings are applied.
 */
export function applyDocumentTitle(document: Document, titleTemplate: string) {
  const heading = document.querySelector("main h1")?.textContent?.trim();
  const appName = document.querySelector(".site-title span")?.textContent?.trim();
  if (heading && appName) {
    const title = formatCopy(titleTemplate, { heading, appName });
    if (document.title !== title) document.title = title;
  }
}

type StarlightLabels = { skipToContentLabel: string; previous: string; next: string };

/** Replaces the first text of an element that holds text before its other children. */
function replaceLeadingText(element: Element | null, text: string) {
  const label = [...(element?.childNodes ?? [])].find(
    (node) => node.nodeType === node.TEXT_NODE && node.textContent?.trim(),
  );
  if (label?.textContent?.trim() !== text) updateText(label ?? null, text);
}

/**
 * Applies the published skip link and page link labels. Starlight renders these without `data-config-*`
 * hooks, so they are found by the markup of its `SkipLink` and `Pagination` components.
 */
export function applyStarlightLabels(document: Document, labels: StarlightLabels) {
  updateText(document.querySelector("a.sl-skip-link"), labels.skipToContentLabel);
  replaceLeadingText(document.querySelector('.pagination-links a[rel="prev"] > span'), labels.previous);
  replaceLeadingText(document.querySelector('.pagination-links a[rel="next"] > span'), labels.next);
}
