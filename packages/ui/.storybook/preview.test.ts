// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test } from "vitest";
import { Spinner } from "../index.ts";
import preview, { withPublishedCopy } from "./preview.ts";

afterEach(cleanup);

test("enables expanded controls and a11y checks in Storybook preview", () => {
  expect(preview.parameters?.["a11y"]).toEqual({ test: "error" });
  expect(preview.parameters?.["controls"]).toEqual({ expanded: true });
});

test("renders every story inside the UI kit provider with the default published copy", () => {
  expect([preview.decorators].flat()).toEqual([withPublishedCopy]);
  render(withPublishedCopy(() => createElement(Spinner)));
  expect(screen.getByRole("status").textContent).toBe("Loading");
});
