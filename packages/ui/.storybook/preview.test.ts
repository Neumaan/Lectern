import { expect, test } from "vitest";
import preview from "./preview.ts";

test("enables expanded controls and a11y checks in Storybook preview", () => {
  expect(preview.parameters?.["a11y"]).toEqual({ test: "error" });
  expect(preview.parameters?.["controls"]).toEqual({ expanded: true });
});
