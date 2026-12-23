import { expect, test } from "vitest";
import { defineCollection } from "./astro-content.ts";

test("returns the collection definition unchanged", () => {
  const definition = { loader: { name: "test-loader" } };
  expect(defineCollection(definition)).toBe(definition);
});
