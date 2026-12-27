import { formatCopy } from "@acme/config";

/**
 * Titles the page with the copy's title template, filled with the heading and product name the page shows
 * once the published settings are applied.
 */
export function applyDocumentTitle(document: Document, titleTemplate: string) {
  const heading = document.querySelector("main h1")?.textContent?.trim();
  const appName = document.querySelector(".site-title span")?.textContent?.trim();
  if (heading && appName) document.title = formatCopy(titleTemplate, { heading, appName });
}

type StarlightLabels = { skipToContentLabel: string; previous: string; next: string };

/** Replaces the first text of an element that holds text before its other children. */
function replaceLeadingText(element: Element | null, text: string) {
  const label = [...(element?.childNodes ?? [])].find(
    (node) => node.nodeType === node.TEXT_NODE && node.textContent?.trim(),
  );
  if (label) label.textContent = text;
}

/**
 * Applies the published skip link and page link labels. Starlight renders these without `data-config-*`
 * hooks, so they are found by the markup of its `SkipLink` and `Pagination` components.
 */
export function applyStarlightLabels(document: Document, labels: StarlightLabels) {
  const skipLink = document.querySelector("a.sl-skip-link");
  if (skipLink) skipLink.textContent = labels.skipToContentLabel;
  replaceLeadingText(document.querySelector('.pagination-links a[rel="prev"] > span'), labels.previous);
  replaceLeadingText(document.querySelector('.pagination-links a[rel="next"] > span'), labels.next);
}
