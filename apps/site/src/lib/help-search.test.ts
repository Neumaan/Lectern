// @vitest-environment jsdom
import { expect, test } from "vitest";
import { syncSearchButtonLabel } from "./help-search.ts";

test("keeps the desktop name computed from the visible search text and restores the mobile name", () => {
  const button = document.createElement("button");
  button.setAttribute("aria-label", "Search");
  const text = document.createElement("span");
  text.setAttribute("aria-hidden", "true");
  button.append(text);

  syncSearchButtonLabel(button, true);
  expect([button.getAttribute("aria-label"), text.getAttribute("aria-hidden")]).toEqual([null, null]);

  syncSearchButtonLabel(button, false);
  expect([button.getAttribute("aria-label"), text.getAttribute("aria-hidden")]).toEqual(["Search", "true"]);
});
