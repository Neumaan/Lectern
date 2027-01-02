import { expect, test } from "vitest";
import {
  EXAMPLE_CATEGORIES,
  exampleActionHref,
  hasPublicExamples,
  MISSING_EXAMPLE_MESSAGE,
  PRODUCTION_EXAMPLES,
  resolveExampleSelection,
  type ExampleRecord,
} from "./examples-catalog.ts";

const TEST_EXAMPLES: readonly ExampleRecord[] = [
  {
    slug: "seed-pitch",
    title: "Seed Round Pitch",
    category: "business-pitch",
    summary: "An early-stage pitch structured around problem, traction, and roadmap.",
    briefDraft: "Create a concise pitch deck for prospective seed investors.",
    slides: [
      { index: 0, title: "Cover", caption: "Company introduction" },
      { index: 1, title: "Problem", caption: "What customers struggle with today" },
    ],
  },
  {
    slug: "annual-report",
    title: "Annual Operations Report",
    category: "report",
    summary: "A year-in-review report summarizing outcomes and priorities.",
    briefDraft: "Summarize annual performance, milestones, and goals for next year.",
    slides: [{ index: 0, title: "Summary", caption: "Year at a glance" }],
  },
];

test("defines the six Q8 example categories", () => {
  expect(EXAMPLE_CATEGORIES.map((category) => category.key)).toEqual([
    "business-pitch",
    "education",
    "research",
    "sales",
    "report",
    "personal",
  ]);
});

test("resolves matching examples and explains missing or removed examples without substituting", () => {
  expect(resolveExampleSelection(TEST_EXAMPLES, "seed-pitch")).toEqual({
    found: true,
    example: TEST_EXAMPLES[0],
  });
  expect(resolveExampleSelection(TEST_EXAMPLES, "  annual-report  ")).toEqual({
    found: true,
    example: TEST_EXAMPLES[1],
  });
  expect(resolveExampleSelection(TEST_EXAMPLES, "removed-deck")).toEqual({
    found: false,
    message: MISSING_EXAMPLE_MESSAGE,
  });
  expect(resolveExampleSelection(TEST_EXAMPLES, "   ")).toEqual({
    found: false,
    message: MISSING_EXAMPLE_MESSAGE,
  });
  expect(resolveExampleSelection([], "seed-pitch")).toEqual({
    found: false,
    message: MISSING_EXAMPLE_MESSAGE,
  });
});

test("keeps production examples empty and hidden and points action URLs to workspace sign-up", () => {
  expect(PRODUCTION_EXAMPLES).toEqual([]);
  expect(hasPublicExamples()).toBe(false);
  expect(hasPublicExamples(TEST_EXAMPLES)).toBe(true);
  expect(exampleActionHref("seed-pitch", "https://app.lectern.example")).toBe(
    "https://app.lectern.example/onboarding/choose?example=seed-pitch",
  );
  expect(() => exampleActionHref("", "https://app.lectern.example")).toThrow(RangeError);
});
