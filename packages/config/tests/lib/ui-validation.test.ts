import { expect, test } from "vitest";
import { authorshipModeSchema, defaultAuthorshipTheme } from "../../index.ts";

test("accepts hex and rgb colors and rejects unanchored prefixes or suffixes", () => {
  expect(authorshipModeSchema.safeParse(defaultAuthorshipTheme.light).success).toBe(true);
  expect(authorshipModeSchema.safeParse({ ...defaultAuthorshipTheme.light, background: "#abc" }).success).toBe(
    true,
  );
  expect(
    authorshipModeSchema.safeParse({ ...defaultAuthorshipTheme.light, background: "rgb(1 2 3)" }).success,
  ).toBe(true);
  for (const invalid of [
    "prefix#FAF9F6",
    "#FAF9F6 suffix",
    "prefixrgb(1 2 3)",
    "rgb(1 2 3) suffix",
    "#12",
    "#123456789",
    "red",
  ]) {
    expect(authorshipModeSchema.safeParse({ ...defaultAuthorshipTheme.light, background: invalid }).success).toBe(
      false,
    );
  }
});
