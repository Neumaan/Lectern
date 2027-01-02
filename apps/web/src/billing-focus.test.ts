// @vitest-environment jsdom
import { expect, test } from "vitest";
import { renderHook } from "@testing-library/react";
import { focusReason, useRestoredPage } from "./billing-focus.ts";

test("useRestoredPage calls unlock only for persisted pageshow events", () => {
  let calls = 0;
  const { unmount } = renderHook(() => useRestoredPage(() => (calls += 1)));
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
  expect(calls).toBe(0);
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  expect(calls).toBe(1);
  unmount();
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  expect(calls).toBe(1);
});

test("focusReason focuses the provided element and tolerates null", () => {
  const div = document.createElement("div");
  div.tabIndex = -1;
  document.body.append(div);
  focusReason(null);
  expect(document.activeElement).not.toBe(div);
  focusReason(div);
  expect(document.activeElement).toBe(div);
  div.remove();
});
