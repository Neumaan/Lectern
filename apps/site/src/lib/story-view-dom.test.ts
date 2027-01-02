// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { computeStoryFrame } from "./story-layout.ts";
import { applyFrame, clearInlineStyles, collectStoryDom, measureWidth } from "./story-view-dom.ts";

function buildMarkup(): string {
  return [
    '<button type="button" data-story-step="0">Brief</button>',
    '<button type="button" data-story-step="2">Slides</button>',
    '<section data-story><div class="story-pinned-stage">',
    '<div class="stage-paper"><a href="/sign-up">Get started</a></div><div class="stage-rows"></div>',
    '<div class="stage-guest-comment"></div>',
    '<span class="stage-phrase" data-phrase="2" data-half="0"><span class="stage-phrase-glue"> </span></span>',
    '<div class="stage-slide" data-slide-index="2"></div>',
    '<div class="stage-cap stage-cap-2"></div>',
    "</div></section>",
  ].join("");
}

const PHRASE_WIDTHS = [200, 200, 200, 200, 200, 200, 200, 200, 200, 200];

function getDom() {
  const story = document.querySelector<HTMLElement>("[data-story]");
  if (!story) throw new Error("missing story element");
  return { story, dom: collectStoryDom(story) };
}

function frameAt(scrollProgress: number) {
  return computeStoryFrame({ width: 1440, height: 900, phraseWidths: PHRASE_WIDTHS, scrollProgress });
}

describe("story-view-dom", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = buildMarkup();
  });

  test("collects story elements and toggles CTA interactivity with paper visibility", () => {
    const { dom } = getDom();
    expect(dom.phraseNodes).toHaveLength(5);
    expect(dom.stepButtons).toHaveLength(2);
    expect(measureWidth(null)).toBe(0);
    const cta = dom.paper?.querySelector<HTMLAnchorElement>("a[href]");
    applyFrame(dom, frameAt(0), 0);
    expect([dom.paper?.style.visibility, dom.paper?.style.pointerEvents, cta?.tabIndex]).toEqual([
      "visible",
      "",
      0,
    ]);
    applyFrame(dom, frameAt(2), 2);
    expect([dom.paper?.style.visibility, dom.paper?.style.pointerEvents, cta?.tabIndex]).toEqual([
      "hidden",
      "none",
      -1,
    ]);
  });

  test("applies stage styling, step state, and clears inline styles", () => {
    const { story, dom } = getDom();
    applyFrame(dom, frameAt(2), 2);
    expect(dom.stage?.style.background).toBe("var(--surface-sunken)");
    expect(dom.stepButtons[1]?.getAttribute("aria-current")).toBe("step");
    clearInlineStyles(story);
    expect([dom.paper?.style.opacity, dom.paper?.style.visibility, dom.paper?.style.pointerEvents]).toEqual([
      "",
      "",
      "",
    ]);
  });
});
