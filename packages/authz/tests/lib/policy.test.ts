import { expect, test } from "vitest";
import { evaluateArtifactAccess } from "../../index.ts";

test("denies access by default when context is empty", () => {
  expect(evaluateArtifactAccess({})).toEqual({ allowed: false, reason: "MISSING_CONTEXT" });
});
