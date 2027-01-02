import { expect, test } from "vitest";
import {
  creationCopyOverridesSchema,
  creationCopySchema,
  defaultCreationCopy,
  mergeCreationCopy,
} from "../../index.ts";

test("defaultCreationCopy satisfies creationCopySchema with all capabilities disabled", () => {
  const parsed = creationCopySchema.parse(defaultCreationCopy);
  expect(parsed.heading).toBe("Create a deck");
  expect(parsed.credits).toBe("{credits} credits available");
  expect(parsed.examples).toHaveLength(2);
  expect(parsed.capabilities).toEqual({
    uploads: false,
    links: false,
    templates: false,
    language: false,
    preferences: false,
  });
});

test("mergeCreationCopy keeps defaults when omitted and applies valid partial overrides", () => {
  expect(mergeCreationCopy()).toEqual(defaultCreationCopy);
  const merged = mergeCreationCopy({
    heading: "Start a presentation",
    credits: "Remaining: {credits}",
    examples: [{ label: "Pitch", brief: "Present the idea to investors." }],
  });
  expect(merged.heading).toBe("Start a presentation");
  expect(merged.credits).toBe("Remaining: {credits}");
  expect(merged.examples).toEqual([{ label: "Pitch", brief: "Present the idea to investors." }]);
  expect(merged.submitLabel).toBe("Create deck");
});

test("creationCopySchema enforces placeholder tokens, example count cap, and false capabilities", () => {
  expect(creationCopyOverridesSchema.safeParse({ credits: "No placeholder here" }).success).toBe(false);
  expect(creationCopyOverridesSchema.safeParse({ credits: "{credits} and {extra}" }).success).toBe(false);
  const thirteenExamples = Array.from({ length: 13 }, (_, index) => ({
    label: `Example ${index + 1}`,
    brief: "A short example brief.",
  }));
  expect(creationCopyOverridesSchema.safeParse({ examples: thirteenExamples }).success).toBe(false);
  expect(creationCopyOverridesSchema.safeParse({ heading: "<em>Create</em>" }).success).toBe(false);
  expect(creationCopyOverridesSchema.safeParse({ submitLabel: "   " }).success).toBe(false);
  expect(creationCopyOverridesSchema.safeParse({ unknownKey: "value" }).success).toBe(false);
  expect(
    creationCopySchema.safeParse({
      ...defaultCreationCopy,
      capabilities: { ...defaultCreationCopy.capabilities, uploads: true },
    }).success,
  ).toBe(false);
});
