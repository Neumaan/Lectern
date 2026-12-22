import { expect, test } from "vitest";
import { InternalFailure, isAppError } from "../../index.ts";

test("recognizes tagged domain failures", () => {
  expect(isAppError(new InternalFailure({ code: "INTERNAL_ERROR" }))).toBe(true);
  expect(isAppError(new Error("plain"))).toBe(false);
});
