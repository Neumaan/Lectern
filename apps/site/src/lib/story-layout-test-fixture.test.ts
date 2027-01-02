import { expect, test } from "vitest";
import { makeTestStageGeometry } from "./story-layout-test-fixture.ts";

test("makeTestStageGeometry builds desktop and mobile stage geometry with 5 rows and slides", () => {
  const desktop = makeTestStageGeometry(false);
  const mobile = makeTestStageGeometry(true);
  expect([desktop.vp.width, mobile.vp.width]).toEqual([1440, 360]);
  expect(desktop.outline.outlineRows).toHaveLength(5);
  expect(mobile.atSlides).toHaveLength(5);
  expect(desktop.filesRect.width).toBeGreaterThan(0);
});
