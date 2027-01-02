import { expect, test } from "vitest";
import {
  SAMPLE_BRIEF_INTRO,
  SAMPLE_BRIEF_OUTRO,
  SAMPLE_EXPORT_FORMATS,
  SAMPLE_GUEST_COMMENT,
  SAMPLE_PHRASES,
  SAMPLE_SLIDES,
  SAMPLE_STORY_STEPS,
  SAMPLE_THEME_LOOKS,
  SLEEP_SOURCE_NOTE,
  resolveSlideSkin,
  slideSkinStyle,
  type SampleSlide,
  type SlideSkinVars,
} from "./sample-deck.ts";

function assertDeckTokenSkin(skin: SlideSkinVars | null | undefined) {
  expect(skin?.background).toMatch(/^var\(--deck-/u);
  expect(skin?.foreground).toMatch(/^var\(--deck-/u);
  expect(skin?.accent).toMatch(/^var\(--deck-/u);
}

function assertSafeSlideSvg(slide: SampleSlide) {
  expect(slide.svgMarkup).toContain('viewBox="0 0 1600 900"');
  expect(slide.svgMarkup).toContain('aria-hidden="true"');
  expect(slide.svgMarkup).not.toMatch(/<script|\son[a-z]+=|#[0-9a-f]{3,8}\b/iu);
  expect(slide.bookletSvgMarkup).toContain('aria-hidden="true"');
  expect(slide.bookletSvgMarkup).not.toMatch(/<script|#[0-9a-f]{3,8}\b/iu);
  assertDeckTokenSkin(slide.skinCssVars);
}

test("contains the 5 approved paired phrases and sleep citation", () => {
  expect(SAMPLE_STORY_STEPS).toEqual(["Brief", "Outline", "Slides", "Room", "Files"]);
  expect(SAMPLE_PHRASES).toHaveLength(5);
  expect(SAMPLE_BRIEF_INTRO).toBe("The school board meets Tuesday.");
  expect(SAMPLE_BRIEF_OUTRO).toBe("Ten minutes. Plain language, no clip art.");
  expect(SLEEP_SOURCE_NOTE).toBe("American Academy of Sleep Medicine");
  expect(SAMPLE_PHRASES[0]?.firstHalf).toBe("Teenagers need");
  expect(SAMPLE_PHRASES[0]?.secondHalf).toBe("8 to 10 hours of sleep");
  expect(SAMPLE_PHRASES[0]?.source).toBe(SLEEP_SOURCE_NOTE);
  expect(SAMPLE_PHRASES[0]?.isAiSource).toBe(true);
});

test("exposes 5 slides with valid 16:9 SVG viewBox and no scripts, handlers, or raw hex colors", () => {
  expect(SAMPLE_SLIDES).toHaveLength(5);
  for (const slide of SAMPLE_SLIDES) {
    assertSafeSlideSvg(slide);
  }
});

test("keeps halves paired in slide titles", () => {
  for (let i = 0; i < SAMPLE_SLIDES.length; i += 1) {
    const slide = SAMPLE_SLIDES[i];
    const phrase = SAMPLE_PHRASES[i];
    expect(slide?.title).toBe(`${phrase?.firstHalf}\n${phrase?.secondHalf}`);
    expect(slide?.firstHalf).toBe(phrase?.firstHalf);
    expect(slide?.secondHalf).toBe(phrase?.secondHalf);
  }
});

test("defines Morning default plus 6 alternate theme looks using deck tokens", () => {
  expect(SAMPLE_THEME_LOOKS.map((look) => look.id)).toEqual([
    "Morning",
    "Ink",
    "Slate",
    "Taupe",
    "Pine",
    "Violet",
    "Ember",
  ]);
  expect(SAMPLE_THEME_LOOKS[0]?.skinCssVars).toBeNull();
  for (const look of SAMPLE_THEME_LOOKS.slice(1)) {
    assertDeckTokenSkin(look.skinCssVars);
  }
  const morningMove = resolveSlideSkin(2, "Morning");
  expect(morningMove.background).toBe("var(--deck-move-bg)");
  expect(resolveSlideSkin(2, "Ember").background).toBe("var(--deck-ember-bg)");
  expect(slideSkinStyle(morningMove)).toContain("--slide-bg:var(--deck-move-bg)");
});

test("includes guest comment and export formats", () => {
  expect(SAMPLE_GUEST_COMMENT.label).toBe("Marta (guest)");
  expect(SAMPLE_GUEST_COMMENT.body).toBe("Which fall would this start?");
  expect(SAMPLE_EXPORT_FORMATS.map((item) => item.format)).toEqual(["PowerPoint", "PDF", "PNG", "HTML", "Link"]);
});
