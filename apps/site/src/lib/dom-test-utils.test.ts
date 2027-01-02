// @vitest-environment jsdom
import { expect, test } from "vitest";
import { requireEl } from "./dom-test-utils.ts";

test("requireEl returns matched element and throws when selector is absent", () => {
  const root = document.createElement("div");
  root.innerHTML = '<button type="button" data-ok>Go</button>';
  expect(requireEl<HTMLButtonElement>(root, "[data-ok]").textContent).toBe("Go");
  expect(() => requireEl(root, "[data-missing]")).toThrow("Missing element: [data-missing]");
});
