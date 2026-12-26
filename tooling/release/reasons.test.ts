import { expect, test } from "vitest";
import { gateRefusalReasons, gateVerdicts } from "./gate.ts";
import { releasePredecessorSchema } from "./predecessor.ts";
import { smokeFindingSchema } from "./smoke.ts";

const kebabCase = /^[a-z]+(?:-[a-z]+)*$/u;

test("every release stop and refusal reason is kebab-case", () => {
  const [, absent] = releasePredecessorSchema.options;
  const reasons = [
    ...gateVerdicts,
    ...gateRefusalReasons,
    ...absent.shape.reason.options,
    ...smokeFindingSchema.options.map((option) => option.shape.category.value),
  ];
  expect(reasons).toContain("check-failed");
  expect(reasons).toContain("candidate-already-deployed");
  expect(reasons).toContain("admin-route");
  expect(reasons.filter((reason) => !kebabCase.test(reason))).toEqual([]);
});
