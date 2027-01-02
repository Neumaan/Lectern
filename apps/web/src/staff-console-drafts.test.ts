// @vitest-environment jsdom
import { billingCatalogFor, defaultProductSettings } from "@acme/config";
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useActionDrafts } from "./staff-console-drafts.ts";
import { twoVersionHistory } from "./tests/staff-fixtures.ts";

function renderDrafts() {
  let count = 0;
  const createKey = () => `key-${(count += 1)}`;
  const billingDefaults = { ...billingCatalogFor(defaultProductSettings), estimateMarginPercent: 29 };
  return renderHook(() => useActionDrafts({ ...twoVersionHistory(2), billingDefaults }, createKey)).result;
}

const review = (activeVersion: number) => ({
  activeVersion,
  currentSettings: defaultProductSettings,
  candidate: defaultProductSettings,
  changedFields: ["appName" as const],
});

test("starts from the active version with no compared version, offers the other for rollback and renews the key", () => {
  const drafts = renderDrafts();
  expect(JSON.parse(drafts.current.draft)).toMatchObject({ billing: { estimateMarginPercent: 29 } });
  expect([drafts.current.comparedVersion, drafts.current.rollbackVersion]).toEqual([undefined, "1"]);
  const first = drafts.current.publishKey;
  act(() => drafts.current.changePublishReason("Rename"));
  const second = drafts.current.publishKey;
  act(() => drafts.current.changeDraft("{}"));
  expect(new Set([first, second, drafts.current.publishKey]).size).toBe(3);
  expect([drafts.current.publishReason, drafts.current.draft]).toEqual(["Rename", "{}"]);
});

test("asks for a fresh review once the active version changed, and accepts the version it was compared with", () => {
  const drafts = renderDrafts();
  act(() => drafts.current.compareWith(review(2)));
  act(() => drafts.current.activeVersionChanged());
  expect([drafts.current.review, drafts.current.comparedVersion, drafts.current.reviewAgain]).toEqual([
    undefined,
    undefined,
    true,
  ]);
  act(() => drafts.current.compareWith(review(3)));
  expect([drafts.current.comparedVersion, drafts.current.reviewAgain]).toEqual([3, false]);
  act(() => drafts.current.published(4));
  expect([drafts.current.review, drafts.current.comparedVersion]).toEqual([undefined, 4]);
});

test("clears the compared version when the draft changes after a review or publish so publishing requires re-review", () => {
  const drafts = renderDrafts();
  act(() => drafts.current.compareWith(review(2)));
  expect([drafts.current.review?.activeVersion, drafts.current.comparedVersion]).toEqual([2, 2]);
  act(() => drafts.current.changeDraft(JSON.stringify({ ...defaultProductSettings, appName: "Changed" })));
  expect([drafts.current.review, drafts.current.comparedVersion, drafts.current.reviewAgain]).toEqual([
    undefined,
    undefined,
    false,
  ]);
  act(() => drafts.current.compareWith(review(2)));
  expect([drafts.current.review?.activeVersion, drafts.current.comparedVersion]).toEqual([2, 2]);
  act(() => drafts.current.published(3));
  expect([drafts.current.review, drafts.current.comparedVersion]).toEqual([undefined, 3]);
  act(() => drafts.current.changeDraft(JSON.stringify({ ...defaultProductSettings, appName: "After Publish" })));
  expect([drafts.current.review, drafts.current.comparedVersion]).toEqual([undefined, undefined]);
});
