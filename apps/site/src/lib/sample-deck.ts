/**
 * Single source of truth for the approved school start-time sample deck.
 * All slide colors reference `--deck-*` CSS custom properties defined in `site.css`.
 */

import { BOOKLET_CROPS, SLIDE_ART_BODIES, wrapSvg } from "./sample-deck-art.ts";

export const SAMPLE_STORY_STEPS = ["Brief", "Outline", "Slides", "Room", "Files"] as const;

export const SAMPLE_BRIEF_INTRO = "The school board meets Tuesday.";
export const SAMPLE_BRIEF_OUTRO = "Ten minutes. Plain language, no clip art.";
export const SLEEP_SOURCE_NOTE = "American Academy of Sleep Medicine";

export interface SamplePhrase {
  readonly index: number;
  readonly id: string;
  readonly firstHalf: string;
  readonly secondHalf: string;
  readonly source: string;
  readonly isAiSource: boolean;
  readonly pictureLabel: string;
  readonly shortTitle: string;
}

export const SAMPLE_PHRASES: readonly SamplePhrase[] = [
  {
    index: 0,
    id: "sleep",
    firstHalf: "Teenagers need",
    secondHalf: "8 to 10 hours of sleep",
    source: SLEEP_SOURCE_NOTE,
    isAiSource: true,
    pictureLabel: "Sleep chart",
    shortTitle: "Case for change",
  },
  {
    index: 1,
    id: "bell",
    firstHalf: "Our first bell",
    secondHalf: "is at 7:20",
    source: "Your words",
    isAiSource: false,
    pictureLabel: "Clock",
    shortTitle: "One number",
  },
  {
    index: 2,
    id: "move",
    firstHalf: "Move it",
    secondHalf: "to 8:30",
    source: "Your words",
    isAiSource: false,
    pictureLabel: "Sunrise",
    shortTitle: "Big ask",
  },
  {
    index: 3,
    id: "buses",
    firstHalf: "The buses are",
    secondHalf: "the hard part",
    source: "bus-routes.xlsx",
    isAiSource: true,
    pictureLabel: "Route map",
    shortTitle: "Plan",
  },
  {
    index: 4,
    id: "vote",
    firstHalf: "Vote on",
    secondHalf: "a one-year trial",
    source: "Your words",
    isAiSource: false,
    pictureLabel: "Calendar",
    shortTitle: "Decision",
  },
];

export interface SlideSkinVars {
  readonly background: string;
  readonly foreground: string;
  readonly accent: string;
  readonly hand?: string;
}

export type ThemeLookId = "Morning" | "Ink" | "Slate" | "Taupe" | "Pine" | "Violet" | "Ember";

export interface SampleThemeLook {
  readonly id: ThemeLookId;
  readonly label: string;
  readonly skinCssVars: SlideSkinVars | null;
}

const SKIN_SLEEP: SlideSkinVars = {
  background: "var(--deck-sleep-bg)",
  foreground: "var(--deck-sleep-fg)",
  accent: "var(--deck-sleep-accent)",
};
const SKIN_BELL: SlideSkinVars = {
  background: "var(--deck-bell-bg)",
  foreground: "var(--deck-bell-fg)",
  accent: "var(--deck-bell-accent)",
  hand: "var(--deck-bell-hand)",
};
const SKIN_MOVE: SlideSkinVars = {
  background: "var(--deck-move-bg)",
  foreground: "var(--deck-move-fg)",
  accent: "var(--deck-move-accent)",
};
const SKIN_BUSES: SlideSkinVars = {
  background: "var(--deck-buses-bg)",
  foreground: "var(--deck-buses-fg)",
  accent: "var(--deck-buses-accent)",
};
const SKIN_VOTE: SlideSkinVars = {
  background: "var(--deck-vote-bg)",
  foreground: "var(--deck-vote-fg)",
  accent: "var(--deck-vote-accent)",
};
const SKIN_INK: SlideSkinVars = {
  background: "var(--deck-ink-bg)",
  foreground: "var(--deck-ink-fg)",
  accent: "var(--deck-ink-accent)",
};
const SKIN_EMBER: SlideSkinVars = {
  background: "var(--deck-ember-bg)",
  foreground: "var(--deck-ember-fg)",
  accent: "var(--deck-ember-accent)",
};

export const SAMPLE_THEME_LOOKS: readonly SampleThemeLook[] = [
  { id: "Morning", label: "Morning", skinCssVars: null },
  { id: "Ink", label: "Ink", skinCssVars: SKIN_INK },
  { id: "Slate", label: "Slate", skinCssVars: SKIN_BELL },
  { id: "Taupe", label: "Taupe", skinCssVars: SKIN_VOTE },
  { id: "Pine", label: "Pine", skinCssVars: SKIN_BUSES },
  { id: "Violet", label: "Violet", skinCssVars: SKIN_SLEEP },
  { id: "Ember", label: "Ember", skinCssVars: SKIN_EMBER },
];

const DEFAULT_SKINS: readonly SlideSkinVars[] = [SKIN_SLEEP, SKIN_BELL, SKIN_MOVE, SKIN_BUSES, SKIN_VOTE];

export interface SampleSlide {
  readonly index: number;
  readonly id: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly firstHalf: string;
  readonly secondHalf: string;
  readonly source: string;
  readonly isAiSource: boolean;
  readonly pictureLabel: string;
  readonly skinCssVars: SlideSkinVars;
  readonly svgMarkup: string;
  readonly bookletSvgMarkup: string;
}

export const SAMPLE_SLIDES: readonly SampleSlide[] = SAMPLE_PHRASES.map((phrase, idx) => {
  const skinCssVars = DEFAULT_SKINS[idx] ?? SKIN_SLEEP;
  const body = SLIDE_ART_BODIES[idx] ?? "";
  const crop = BOOKLET_CROPS[idx] ?? "0 0 1600 900";
  return {
    index: phrase.index,
    id: phrase.id,
    title: `${phrase.firstHalf}\n${phrase.secondHalf}`,
    shortTitle: phrase.shortTitle,
    firstHalf: phrase.firstHalf,
    secondHalf: phrase.secondHalf,
    source: phrase.source,
    isAiSource: phrase.isAiSource,
    pictureLabel: phrase.pictureLabel,
    skinCssVars,
    svgMarkup: wrapSvg(body),
    bookletSvgMarkup: wrapSvg(body, crop, "xMidYMax meet"),
  };
});

/** Builds an inline CSS custom-property declaration string for a slide skin. */
export function slideSkinStyle(skin: SlideSkinVars): string {
  const hand = skin.hand ? `;--slide-hand:${skin.hand}` : "";
  return `--slide-bg:${skin.background};--slide-fg:${skin.foreground};--slide-accent:${skin.accent}${hand}`;
}

/** Resolves the skin variables for a slide index and optional theme look override. */
export function resolveSlideSkin(slideIndex: number, lookId: ThemeLookId = "Morning"): SlideSkinVars {
  const look = SAMPLE_THEME_LOOKS.find((entry) => entry.id === lookId);
  if (look?.skinCssVars) return look.skinCssVars;
  return SAMPLE_SLIDES[slideIndex]?.skinCssVars ?? SKIN_MOVE;
}

export interface SampleGuestComment {
  readonly author: string;
  readonly role: string;
  readonly label: string;
  readonly body: string;
}

export const SAMPLE_GUEST_COMMENT: SampleGuestComment = {
  author: "Marta",
  role: "guest",
  label: "Marta (guest)",
  body: "Which fall would this start?",
};

export interface SampleExportFormat {
  readonly format: string;
  readonly note: string;
}

export const SAMPLE_EXPORT_FORMATS: readonly SampleExportFormat[] = [
  { format: "PowerPoint", note: "still editable" },
  { format: "PDF", note: "ready to print" },
  { format: "PNG", note: "one per slide" },
  { format: "HTML", note: "opens anywhere" },
  { format: "Link", note: "with comments" },
];
