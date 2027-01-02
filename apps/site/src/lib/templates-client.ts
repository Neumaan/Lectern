/**
 * Progressive-enhancement controls for /templates filtering, /examples missing-item notices,
 * and slide preview galleries shared by /templates/[slug] and /examples/[slug].
 */

import { formatTemplateFilterCount, SLIDE_PREVIEW_COPY } from "./public-pages-copy.ts";
import { clampSlideIndex } from "./templates-catalog.ts";

const SWIPE_THRESHOLD_PX = 40;

type FilterControls = {
  readonly searchInput: HTMLInputElement | null;
  readonly categorySelect: HTMLSelectElement | null;
  readonly styleSelect: HTMLSelectElement | null;
  readonly useCaseSelect: HTMLSelectElement | null;
  readonly resetButton: HTMLButtonElement | null;
  readonly countNode: HTMLElement | null;
  readonly emptyResultsNode: HTMLElement | null;
  readonly cards: readonly HTMLElement[];
};
type FilterValues = {
  readonly query: string;
  readonly category: string;
  readonly style: string;
  readonly useCase: string;
};
type PreviewElements = {
  readonly preview: HTMLElement;
  readonly panels: readonly HTMLElement[];
  readonly thumbs: readonly HTMLButtonElement[];
  readonly prevBtn: HTMLButtonElement | null;
  readonly nextBtn: HTMLButtonElement | null;
  readonly statusNode: HTMLElement | null;
  readonly stage: HTMLElement | null;
  readonly fullscreenBtn: HTMLButtonElement | null;
};

function matchesFilterValue(actual: string, selected: string): boolean {
  const normalized = selected.trim().toLowerCase();
  return normalized.length === 0 || actual.trim().toLowerCase() === normalized;
}

function readFilterControls(container: HTMLElement): FilterControls {
  return {
    searchInput: container.querySelector<HTMLInputElement>("[data-template-search]"),
    categorySelect: container.querySelector<HTMLSelectElement>('[data-template-filter="category"]'),
    styleSelect: container.querySelector<HTMLSelectElement>('[data-template-filter="style"]'),
    useCaseSelect: container.querySelector<HTMLSelectElement>('[data-template-filter="useCase"]'),
    resetButton: container.querySelector<HTMLButtonElement>("[data-template-reset]"),
    countNode: container.querySelector<HTMLElement>("[data-template-count]"),
    emptyResultsNode: container.querySelector<HTMLElement>("[data-template-empty-results]"),
    cards: [...container.querySelectorAll<HTMLElement>("[data-template-card]")],
  };
}

function readFilterValues(controls: FilterControls): FilterValues {
  return {
    query: controls.searchInput?.value.trim().toLowerCase() ?? "",
    category: controls.categorySelect?.value ?? "",
    style: controls.styleSelect?.value ?? "",
    useCase: controls.useCaseSelect?.value ?? "",
  };
}

function cardMatchesFilters(card: HTMLElement, filters: FilterValues): boolean {
  const searchText = card.dataset["searchText"] ?? "";
  return (
    (filters.query.length === 0 || searchText.includes(filters.query)) &&
    matchesFilterValue(card.dataset["category"] ?? "", filters.category) &&
    matchesFilterValue(card.dataset["style"] ?? "", filters.style) &&
    matchesFilterValue(card.dataset["useCase"] ?? "", filters.useCase)
  );
}

function applyTemplateFilters(controls: FilterControls): void {
  const filters = readFilterValues(controls);
  let visible = 0;

  for (const card of controls.cards) {
    const matches = cardMatchesFilters(card, filters);
    card.hidden = !matches;
    if (matches) visible += 1;
  }

  if (controls.countNode)
    controls.countNode.textContent = formatTemplateFilterCount(visible, controls.cards.length);
  if (controls.emptyResultsNode) controls.emptyResultsNode.hidden = visible > 0;
}

function resetTemplateFilters(controls: FilterControls): void {
  if (controls.searchInput) controls.searchInput.value = "";
  if (controls.categorySelect) controls.categorySelect.value = "";
  if (controls.styleSelect) controls.styleSelect.value = "";
  if (controls.useCaseSelect) controls.useCaseSelect.value = "";
  applyTemplateFilters(controls);
  controls.searchInput?.focus();
}

export function initTemplateFilters(root: Document | HTMLElement = document): () => void {
  const container = root.querySelector<HTMLElement>("[data-template-filters]");
  if (!container) return () => {};

  const controls = readFilterControls(container);
  if (controls.cards.length === 0) return () => {};

  const controller = new AbortController();
  const { signal } = controller;
  const apply = () => applyTemplateFilters(controls);

  controls.searchInput?.addEventListener("input", apply, { signal });
  controls.categorySelect?.addEventListener("change", apply, { signal });
  controls.styleSelect?.addEventListener("change", apply, { signal });
  controls.useCaseSelect?.addEventListener("change", apply, { signal });
  controls.resetButton?.addEventListener("click", () => resetTemplateFilters(controls), { signal });

  apply();
  return () => {
    controller.abort();
  };
}

function readPreviewElements(preview: HTMLElement): PreviewElements {
  return {
    preview,
    panels: [...preview.querySelectorAll<HTMLElement>("[data-slide-panel]")],
    thumbs: [...preview.querySelectorAll<HTMLButtonElement>("[data-slide-thumb]")],
    prevBtn: preview.querySelector<HTMLButtonElement>("[data-slide-prev]"),
    nextBtn: preview.querySelector<HTMLButtonElement>("[data-slide-next]"),
    statusNode: preview.querySelector<HTMLElement>("[data-slide-status]"),
    stage: preview.querySelector<HTMLElement>("[data-slide-stage]"),
    fullscreenBtn: preview.querySelector<HTMLButtonElement>("[data-slide-fullscreen]"),
  };
}

function renderActiveSlide(elements: PreviewElements, index: number): void {
  const total = elements.panels.length;
  for (let i = 0; i < total; i += 1) {
    const panel = elements.panels[i];
    if (panel) panel.hidden = i !== index;
  }
  for (let i = 0; i < elements.thumbs.length; i += 1) {
    const thumb = elements.thumbs[i];
    if (thumb) thumb.setAttribute("aria-current", i === index ? "true" : "false");
  }
  if (elements.prevBtn) elements.prevBtn.disabled = index === 0;
  if (elements.nextBtn) elements.nextBtn.disabled = index === total - 1;
  if (elements.statusNode) elements.statusNode.textContent = SLIDE_PREVIEW_COPY.slideStatus(index, total);
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

function bindPreviewKeyboard(preview: HTMLElement, step: (delta: number) => void, signal: AbortSignal): void {
  preview.addEventListener(
    "keydown",
    (event) => {
      if (isEditableTarget(event.target)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      }
    },
    { signal },
  );
}

function bindPreviewTouch(stage: HTMLElement, step: (delta: number) => void, signal: AbortSignal): void {
  let startX: number | null = null;
  let startY: number | null = null;

  stage.addEventListener(
    "touchstart",
    (event) => {
      const touch = event.changedTouches[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
    },
    { passive: true, signal },
  );

  stage.addEventListener(
    "touchend",
    (event) => {
      const touch = event.changedTouches[0];
      if (!touch || startX === null || startY === null) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      startX = null;
      startY = null;
      if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
      step(dx < 0 ? 1 : -1);
    },
    { passive: true, signal },
  );
}

async function toggleStageFullscreen(stage: HTMLElement, button: HTMLButtonElement): Promise<void> {
  try {
    if (document.fullscreenElement === stage) {
      await document.exitFullscreen();
    } else {
      await stage.requestFullscreen();
    }
  } catch (error) {
    reportError(error instanceof Error ? error : new Error("Fullscreen toggle failed."));
    button.hidden = true;
    button.dataset["fullscreenUnavailable"] = "true";
  }
}

function bindPreviewFullscreen(elements: PreviewElements, signal: AbortSignal): void {
  const { fullscreenBtn, stage } = elements;
  if (!fullscreenBtn || !stage) return;
  if (typeof stage.requestFullscreen !== "function") {
    fullscreenBtn.hidden = true;
    return;
  }
  const syncState = (): void => {
    const active = document.fullscreenElement === stage;
    fullscreenBtn.setAttribute("aria-pressed", String(active));
    fullscreenBtn.textContent = active ? SLIDE_PREVIEW_COPY.exitFullscreen : SLIDE_PREVIEW_COPY.fullscreen;
  };
  document.addEventListener("fullscreenchange", syncState, { signal });
  fullscreenBtn.addEventListener("click", () => void toggleStageFullscreen(stage, fullscreenBtn), { signal });
  syncState();
}

function setupSinglePreview(preview: HTMLElement, signal: AbortSignal): void {
  const elements = readPreviewElements(preview);
  const total = elements.panels.length;
  if (total === 0) return;

  let currentIndex = 0;
  const showSlide = (nextIndex: number): void => {
    currentIndex = clampSlideIndex(nextIndex, total);
    renderActiveSlide(elements, currentIndex);
  };
  const step = (delta: number): void => showSlide(currentIndex + delta);

  elements.prevBtn?.addEventListener("click", () => step(-1), { signal });
  elements.nextBtn?.addEventListener("click", () => step(1), { signal });
  for (let i = 0; i < elements.thumbs.length; i += 1) {
    elements.thumbs[i]?.addEventListener("click", () => showSlide(i), { signal });
  }

  bindPreviewKeyboard(preview, step, signal);
  if (elements.stage) bindPreviewTouch(elements.stage, step, signal);
  bindPreviewFullscreen(elements, signal);

  preview.dataset["previewEnhanced"] = "true";
  showSlide(0);
}

export function initSlidePreview(root: Document | HTMLElement = document): () => void {
  const previews = [...root.querySelectorAll<HTMLElement>("[data-slide-preview]")];
  if (previews.length === 0) return () => {};
  const controller = new AbortController();
  for (const preview of previews) setupSinglePreview(preview, controller.signal);
  return () => controller.abort();
}
function parseSlugList(raw: string | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed) && parsed.every((item): item is string => typeof item === "string") ? parsed : [];
  } catch (error) {
    reportError(error instanceof Error ? error : new Error("Failed to parse known example slugs."));
    return [];
  }
}
export function initExamplesMissingNotice(root: Document | HTMLElement = document): void {
  const container = root.querySelector<HTMLElement>("[data-examples-root]");
  const notice = root.querySelector<HTMLElement>("[data-example-missing-notice]");
  if (!container || !notice) return;
  const requested = new URLSearchParams(window.location.search).get("example")?.trim() ?? "";
  if (requested.length > 0 && !parseSlugList(container.dataset["knownExampleSlugs"]).includes(requested)) {
    notice.hidden = false;
  }
}
