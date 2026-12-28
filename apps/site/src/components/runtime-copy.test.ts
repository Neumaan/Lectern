// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { beforeEach, expect, test } from "vitest";
import {
  applyDocumentTitle,
  applyStarlightLabels,
  updateAriaLabel,
  updateDescription,
  updateLinkVisibility,
  updateLocalization,
} from "./runtime-copy.ts";

beforeEach(() => {
  document.head.innerHTML = "<title>Help | Lectern</title>";
  document.body.innerHTML = [
    '<header><a class="site-title" href="/"><span> Studio &amp; Co </span></a></header>',
    '<main><h1 id="_top"> Support </h1></main>',
  ].join("");
});

test("titles the page with a published template that puts the product name first", () => {
  applyDocumentTitle(document, "{appName}: {heading}");
  expect(document.title).toBe("Studio & Co: Support");
});

test("titles the page with the default template and a template without the product name", () => {
  applyDocumentTitle(document, defaultPublicContent.copy.titleTemplate);
  expect(document.title).toBe("Support | Studio & Co");
  applyDocumentTitle(document, "{heading}");
  expect(document.title).toBe("Support");
});

test("keeps the built title when the page has no heading to name", () => {
  document.querySelector("main")?.replaceChildren();
  applyDocumentTitle(document, "{appName}: {heading}");
  expect(document.title).toBe("Help | Lectern");
});

/** Starlight's skip link and page links as its `SkipLink` and `Pagination` components render them. */
const starlightLinks = [
  '<a class="sl-skip-link" href="#_top">Skip to content</a>',
  '<div class="pagination-links" dir="ltr">',
  '<a href="/" rel="prev"><svg aria-hidden="true"></svg><span>Previous<br><span class="link-title">Home</span></span></a>',
  '<a href="/help" rel="next"><svg aria-hidden="true"></svg><span> Next <br><span class="link-title">Help</span></span></a>',
  "</div>",
].join("");

test("applies the published skip link and page link labels and keeps the linked page titles", () => {
  document.body.innerHTML = starlightLinks;
  applyStarlightLabels(document, { skipToContentLabel: "Jump to the page", previous: "Back", next: "Onward" });
  expect(document.querySelector(".sl-skip-link")?.textContent).toBe("Jump to the page");
  expect(document.querySelector('[rel="prev"]')?.textContent).toBe("BackHome");
  expect(document.querySelector('[rel="next"]')?.textContent).toBe("OnwardHelp");
  expect(document.querySelectorAll(".link-title")).toHaveLength(2);
});

test("refreshing identical published copy leaves the rendered DOM untouched", () => {
  document.title = "Support | Studio & Co";
  document.body.innerHTML = starlightLinks;
  const observer = new MutationObserver(() => undefined);
  observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  applyDocumentTitle(document, defaultPublicContent.copy.titleTemplate);
  applyStarlightLabels(document, { skipToContentLabel: "Skip to content", previous: "Previous", next: "Next" });
  const changes = observer.takeRecords();
  observer.disconnect();
  expect(changes).toEqual([]);
});

test("leaves a page without page links unchanged", () => {
  document.body.innerHTML = '<a class="sl-skip-link" href="#_top">Skip to content</a><main></main>';
  applyStarlightLabels(document, { skipToContentLabel: "Jump to the page", previous: "Back", next: "Onward" });
  expect(document.body.innerHTML).toBe('<a class="sl-skip-link" href="#_top">Jump to the page</a><main></main>');
});

test("sets the accessible name, description, language and direction the settings publish", () => {
  document.head.insertAdjacentHTML("beforeend", '<meta name="description" content="Built">');
  const nav = document.createElement("nav");
  updateAriaLabel(nav, "Main");
  updateDescription(document, "Published");
  updateLocalization(document, { locale: "ar", direction: "rtl" });
  expect(nav.getAttribute("aria-label")).toBe("Main");
  expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe("Published");
  expect([document.documentElement.lang, document.documentElement.dir]).toEqual(["ar", "rtl"]);
});

test("hides and shows a link, keeping the display in step with the hidden flag", () => {
  const link = document.createElement("a");
  updateLinkVisibility(link, false);
  expect([link.hidden, link.style.display]).toEqual([true, "none"]);
  updateLinkVisibility(link, true);
  expect([link.hidden, link.style.display]).toEqual([false, ""]);
});
