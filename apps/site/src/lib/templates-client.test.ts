// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { requireEl } from "./dom-test-utils.ts";
import { initExamplesMissingNotice, initSlidePreview, initTemplateFilters } from "./templates-client.ts";

function renderFiltersDom(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `
    <div data-template-filters>
      <input type="search" data-template-search />
      <select data-template-filter="category">
        <option value="">All</option>
        <option value="Business">Business</option>
        <option value="Research">Research</option>
      </select>
      <select data-template-filter="style"><option value="">All</option></select>
      <select data-template-filter="useCase"><option value="">All</option></select>
      <button type="button" data-template-reset>Reset</button>
      <p data-template-count></p>
      <article
        data-template-card
        data-search-text="quarterly review"
        data-category="Business"
        data-style="Editorial"
        data-use-case="Update"
      ></article>
      <article
        data-template-card
        data-search-text="research readout"
        data-category="Research"
        data-style="Minimal"
        data-use-case="Readout"
      ></article>
      <p hidden data-template-empty-results>Empty</p>
    </div>
  `;
  return root;
}

function renderPreviewDom(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `
    <section data-slide-preview>
      <p data-slide-status></p>
      <button type="button" data-slide-prev>Prev</button>
      <button type="button" data-slide-next>Next</button>
      <button type="button" data-slide-fullscreen aria-pressed="false">Fullscreen</button>
      <div data-slide-stage tabindex="0">
        <figure data-slide-panel></figure>
        <figure data-slide-panel hidden></figure>
        <figure data-slide-panel hidden></figure>
      </div>
      <button type="button" data-slide-thumb aria-current="true">1</button>
      <button type="button" data-slide-thumb aria-current="false">2</button>
      <button type="button" data-slide-thumb aria-current="false">3</button>
    </section>
  `;
  return root;
}

test("filters template cards, updates live count, shows empty state, and resets", () => {
  const root = renderFiltersDom();
  const cleanup = initTemplateFilters(root);
  const search = requireEl<HTMLInputElement>(root, "[data-template-search]");
  const category = requireEl<HTMLSelectElement>(root, '[data-template-filter="category"]');
  const reset = requireEl<HTMLButtonElement>(root, "[data-template-reset]");
  const count = requireEl<HTMLElement>(root, "[data-template-count]");
  const empty = requireEl<HTMLElement>(root, "[data-template-empty-results]");
  const cards = [...root.querySelectorAll<HTMLElement>("[data-template-card]")];

  expect(count.textContent).toBe("Showing all 2 starter templates.");
  category.value = "Business";
  category.dispatchEvent(new Event("change"));
  expect(count.textContent).toBe("Showing 1 of 2 starter templates.");
  expect(cards.map((card) => card.hidden)).toEqual([false, true]);

  search.value = "nomatch";
  search.dispatchEvent(new Event("input"));
  expect(count.textContent).toBe("No starter templates match your filters.");
  expect(empty.hidden).toBe(false);

  reset.click();
  expect(count.textContent).toBe("Showing all 2 starter templates.");
  expect(empty.hidden).toBe(true);
  cleanup();
});

test("steps through slide preview with buttons, thumbnails, and keyboard navigation", () => {
  const root = renderPreviewDom();
  const cleanup = initSlidePreview(root);
  const preview = requireEl<HTMLElement>(root, "[data-slide-preview]");
  const status = requireEl<HTMLElement>(root, "[data-slide-status]");
  const prevBtn = requireEl<HTMLButtonElement>(root, "[data-slide-prev]");
  const nextBtn = requireEl<HTMLButtonElement>(root, "[data-slide-next]");
  const thumbs = [...root.querySelectorAll<HTMLButtonElement>("[data-slide-thumb]")];

  expect(preview.dataset["previewEnhanced"]).toBe("true");
  expect(status.textContent).toBe("Slide 1 of 3");
  expect(prevBtn.disabled).toBe(true);

  nextBtn.click();
  expect(status.textContent).toBe("Slide 2 of 3");
  expect(thumbs.map((thumb) => thumb.getAttribute("aria-current"))).toEqual(["false", "true", "false"]);

  preview.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  expect(status.textContent).toBe("Slide 3 of 3");
  expect(nextBtn.disabled).toBe(true);

  preview.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  expect(status.textContent).toBe("Slide 2 of 3");

  thumbs[0]?.click();
  expect(status.textContent).toBe("Slide 1 of 3");
  cleanup();
});

test("reveals the missing-example notice only for unknown example query parameters", () => {
  const root = document.createElement("div");
  root.innerHTML = `
    <section data-examples-root data-known-example-slugs='["alpha"]'></section>
    <aside hidden data-example-missing-notice></aside>
  `;
  const notice = root.querySelector<HTMLElement>("[data-example-missing-notice]");

  window.history.replaceState(null, "", "/examples?example=alpha");
  initExamplesMissingNotice(root);
  expect(notice?.hidden).toBe(true);

  window.history.replaceState(null, "", "/examples?example=missing");
  initExamplesMissingNotice(root);
  expect(notice?.hidden).toBe(false);
});

test("reports malformed known-example slug JSON via reportError instead of failing silently", () => {
  const reported: Error[] = [];
  vi.stubGlobal("reportError", (error: Error) => {
    reported.push(error);
  });
  try {
    const root = document.createElement("div");
    root.innerHTML = `
      <section data-examples-root data-known-example-slugs='{not-json'></section>
      <aside hidden data-example-missing-notice></aside>
    `;
    window.history.replaceState(null, "", "/examples?example=missing");
    initExamplesMissingNotice(root);
    expect(reported).toHaveLength(1);
    expect(root.querySelector<HTMLElement>("[data-example-missing-notice]")?.hidden).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
