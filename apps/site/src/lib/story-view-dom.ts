/**
 * DOM collection, measurement, and frame-application helpers for `[data-story]` markup.
 */

import { STORY_BASE_FONT_SIZE, type StoryFrame } from "./story-layout.ts";

const SLIDE_REF_WIDTH = 320;
const SLIDE_REF_HEIGHT = 180;

export interface StoryDom {
  readonly story: HTMLElement;
  readonly stage: HTMLElement | null;
  readonly paper: HTMLElement | null;
  readonly rowsWrap: HTMLElement | null;
  readonly guest: HTMLElement | null;
  readonly introEl: HTMLElement | null;
  readonly outroEl: HTMLElement | null;
  readonly phraseNodes: readonly (readonly [HTMLElement | null, HTMLElement | null])[];
  readonly slideNodes: readonly HTMLElement[];
  readonly captionNodes: readonly (HTMLElement | null)[];
  readonly rowNodes: readonly HTMLElement[];
  readonly stepButtons: readonly HTMLButtonElement[];
}

export function collectStoryDom(story: HTMLElement): StoryDom {
  const phraseNodes = Array.from(
    { length: 5 },
    (_, index) =>
      [
        story.querySelector<HTMLElement>(`.stage-phrase[data-phrase="${index}"][data-half="0"]`),
        story.querySelector<HTMLElement>(`.stage-phrase[data-phrase="${index}"][data-half="1"]`),
      ] as const,
  );
  return {
    story,
    stage: story.querySelector<HTMLElement>(".story-pinned-stage"),
    paper: story.querySelector<HTMLElement>(".stage-paper"),
    rowsWrap: story.querySelector<HTMLElement>(".stage-rows"),
    guest: story.querySelector<HTMLElement>(".stage-guest-comment"),
    introEl: story.querySelector<HTMLElement>(".stage-phrase-intro"),
    outroEl: story.querySelector<HTMLElement>(".stage-phrase-outro"),
    phraseNodes,
    slideNodes: [...story.querySelectorAll<HTMLElement>(".stage-slide")].sort(
      (a, b) => Number(a.dataset["slideIndex"]) - Number(b.dataset["slideIndex"]),
    ),
    captionNodes: Array.from({ length: 5 }, (_, i) => story.querySelector<HTMLElement>(`.stage-cap-${i}`)),
    rowNodes: [...story.querySelectorAll<HTMLElement>(".stage-row")].sort(
      (a, b) => Number(a.dataset["rowIndex"]) - Number(b.dataset["rowIndex"]),
    ),
    stepButtons: [...document.querySelectorAll<HTMLButtonElement>("[data-story-step]")],
  };
}

export function measureWidth(el: HTMLElement | null): number {
  if (!el) return 0;
  const prev = {
    transform: el.style.transform,
    fontSize: el.style.fontSize,
    visibility: el.style.visibility,
  };
  el.style.transform = "none";
  el.style.fontSize = `${STORY_BASE_FONT_SIZE}px`;
  el.style.visibility = "hidden";
  const glue = el.querySelector<HTMLElement>(".stage-phrase-glue");
  const prevGlueDisplay = glue ? glue.style.display : "";
  if (glue) glue.style.display = "none";
  const width = el.getBoundingClientRect().width;
  if (glue) glue.style.display = prevGlueDisplay;
  el.style.transform = prev.transform;
  el.style.fontSize = prev.fontSize;
  el.style.visibility = prev.visibility;
  return Math.max(1, width);
}

export function clearInlineStyles(story: HTMLElement): void {
  const selector = ".stage-phrase, .stage-slide, .stage-paper, .stage-rows, .stage-cap, .stage-guest-comment";
  for (const node of story.querySelectorAll<HTMLElement>(selector)) {
    node.style.transform = "";
    node.style.opacity = "";
    node.style.visibility = "";
    node.style.zIndex = "";
    node.style.pointerEvents = "";
  }
}

function setVisibilityByOpacity(el: HTMLElement | null, opacity: number): void {
  if (!el) return;
  el.style.opacity = opacity.toFixed(3);
  el.style.visibility = opacity > 0.02 ? "visible" : "hidden";
}

function applyPaperFrame(paper: HTMLElement | null, frame: StoryFrame): void {
  if (!paper) return;
  paper.style.width = `${frame.paper.width.toFixed(1)}px`;
  paper.style.height = `${frame.paper.height.toFixed(1)}px`;
  paper.style.transform = `translate3d(${frame.paper.x.toFixed(1)}px, ${frame.paper.y.toFixed(1)}px, 0)`;
  setVisibilityByOpacity(paper, frame.paper.opacity);
  const isVisible = frame.paper.opacity > 0.02;
  paper.style.pointerEvents = isVisible ? "" : "none";
  for (const link of paper.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    link.tabIndex = isVisible ? 0 : -1;
  }
}

function applyPhraseFrames(dom: StoryDom, frame: StoryFrame): void {
  for (const phrase of frame.phrases) {
    const node = dom.phraseNodes[phrase.index]?.[phrase.half];
    if (!node) continue;
    node.style.transform = `translate3d(${phrase.x.toFixed(2)}px, ${phrase.y.toFixed(2)}px, 0) scale(${phrase.scale.toFixed(4)})`;
    node.style.opacity = phrase.opacity.toFixed(3);
    node.style.zIndex = phrase.index === 2 ? "12" : "10";
    const glue = node.querySelector<HTMLElement>(".stage-phrase-glue");
    if (glue) glue.style.opacity = frame.briefOpacity.toFixed(3);
  }
}

function applySlideFrames(dom: StoryDom, frame: StoryFrame): void {
  for (const slide of frame.slides) {
    const node = dom.slideNodes[slide.index];
    if (!node) continue;
    const scaleX = slide.width / SLIDE_REF_WIDTH;
    const scaleY = slide.height / SLIDE_REF_HEIGHT;
    node.style.transform = `translate3d(${slide.x.toFixed(2)}px, ${slide.y.toFixed(2)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
    node.style.opacity = slide.opacity.toFixed(3);
    node.style.zIndex = String(slide.zIndex);
    node.style.borderRadius = `${slide.borderRadius.toFixed(1)}px`;
    node.style.setProperty("--tag-opacity", frame.aiTagOpacity.toFixed(3));
  }
}

function applyOutlineRows(dom: StoryDom, frame: StoryFrame): void {
  setVisibilityByOpacity(dom.rowsWrap, frame.outlineOpacity);
  const mobile = window.innerWidth <= 860;
  for (const row of frame.outlineRows) {
    const rowEl = dom.rowNodes[row.index];
    if (!rowEl) continue;
    const line = rowEl.querySelector<HTMLElement>(".stage-row-line");
    const num = rowEl.querySelector<HTMLElement>(".stage-row-num");
    const ai = rowEl.querySelector<HTMLElement>(".stage-row-ai");
    if (line) {
      line.style.left = `${row.x.toFixed(1)}px`;
      line.style.top = `${row.y.toFixed(1)}px`;
    }
    if (num) {
      num.style.left = `${row.x.toFixed(1)}px`;
      num.style.top = `${(row.y + row.height / 2 - 8).toFixed(1)}px`;
    }
    if (ai) {
      ai.style.top = `${row.labelY.toFixed(1)}px`;
      ai.style.left = mobile ? `${row.labelX.toFixed(1)}px` : "";
    }
  }
}

function applyCaptionFrames(dom: StoryDom, frame: StoryFrame): void {
  for (let i = 0; i < dom.captionNodes.length; i += 1) {
    const cap = dom.captionNodes[i] ?? null;
    if (!cap) continue;
    const top = frame.captionTops[i];
    if (top !== undefined && i !== 3) cap.style.top = `${top.toFixed(1)}px`;
    setVisibilityByOpacity(cap, frame.stepOpacities[i] ?? 0);
  }
}

function applyStepButtons(buttons: readonly HTMLButtonElement[], activeStep: number, progress: number): void {
  for (const button of buttons) {
    const step = Number(button.dataset["storyStep"]);
    if (step === activeStep) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
    const stepFill = Math.max(0, Math.min(1, progress - step + 0.3));
    button.style.setProperty("--step-progress", stepFill.toFixed(3));
  }
}

export function applyFrame(dom: StoryDom, frame: StoryFrame, progress: number): void {
  applyPaperFrame(dom.paper, frame);
  applyPhraseFrames(dom, frame);
  applySlideFrames(dom, frame);
  applyOutlineRows(dom, frame);
  if (dom.guest) {
    dom.guest.style.transform = `translate3d(${frame.guestComment.x.toFixed(1)}px, ${frame.guestComment.y.toFixed(1)}px, 0) scale(${frame.guestComment.scale.toFixed(3)})`;
    setVisibilityByOpacity(dom.guest, frame.guestComment.opacity);
  }
  applyCaptionFrames(dom, frame);
  if (dom.stage) {
    dom.stage.style.background = frame.activeStep >= 2 ? "var(--surface-sunken)" : "var(--background)";
  }
  applyStepButtons(dom.stepButtons, frame.activeStep, progress);
}
