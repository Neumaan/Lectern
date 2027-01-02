// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { computeStoryFrame } from "./story-layout.ts";
import { applyFrame, clearInlineStyles, collectStoryDom, measureWidth } from "./story-view-dom.ts";

function buildMarkup(): string {
  return [
    '<button type="button" data-story-step="0">Brief</button>',
    '<button type="button" data-story-step="2">Slides</button>',
    '<section data-story><div class="story-pinned-stage">',
    '<div class="stage-paper"></div><div class="stage-rows"></div>',
    '<div class="stage-guest-comment"></div>',
    '<span class="stage-phrase" data-phrase="2" data-half="0"><span class="stage-phrase-glue"> </span></span>',
    '<div class="stage-slide" data-slide-index="2"></div>',
    '<div class="stage-cap stage-cap-2"></div>',
    "</div></section>",
  ].join("");
}

describe("story-view-dom", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    document.body.innerHTML = buildMarkup();
  });

  test("collects story elements, applies a computed frame, and clears inline styles", () => {
    const story = document.querySelector<HTMLElement>("[data-story]");
    if (!story) throw new Error("missing story element");
    const dom = collectStoryDom(story);
    expect(dom.phraseNodes).toHaveLength(5);
    expect(dom.stepButtons).toHaveLength(2);
    expect(measureWidth(null)).toBe(0);

    const frame = computeStoryFrame({
      width: 1440,
      height: 900,
      phraseWidths: [200, 200, 200, 200, 200, 200, 200, 200, 200, 200],
      scrollProgress: 2,
    });
    applyFrame(dom, frame, 2);
    expect(dom.stage?.style.background).toBe("var(--surface-sunken)");
    expect(dom.stepButtons[1]?.getAttribute("aria-current")).toBe("step");
    expect(dom.paper?.style.visibility).toBe("hidden");

    clearInlineStyles(story);
    expect(dom.paper?.style.opacity).toBe("");
    expect(dom.paper?.style.visibility).toBe("");
  });
});
