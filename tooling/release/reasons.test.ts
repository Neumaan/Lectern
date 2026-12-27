import { expect, test } from "vitest";
import { gateRefusalReasons, gateVerdicts } from "./gate.ts";
import { releasePredecessorSchema } from "./predecessor.ts";
import { smokeOutcomeSchema } from "./rollback.ts";
import { evidenceResults } from "./rollback-evidence.ts";
import { activationSchema, stepFailureSchema } from "./rollback-steps.ts";
import { smokeFindingSchema } from "./smoke.ts";

const kebabCase = /^[a-z]+(?:-[a-z]+)*$/u;

test("every release stop and refusal reason is kebab-case", () => {
  const [, absent] = releasePredecessorSchema.options;
  const [, failedSmoke] = smokeOutcomeSchema.options;
  const reasons = [
    ...evidenceResults,
    ...failedSmoke.shape.cause.options,
    ...activationSchema.shape.outcome.options,
    ...activationSchema.shape.failure.unwrap().options,
    ...stepFailureSchema.shape.failure.options,
    ...gateVerdicts,
    ...gateRefusalReasons,
    ...absent.shape.reason.options,
    ...smokeFindingSchema.options.map((option) => option.shape.category.value),
  ];
  expect(reasons).toContain("check-failed");
  expect(reasons).toContain("candidate-already-deployed");
  expect(reasons).toContain("admin-route");
  expect(reasons).toContain("candidate-reverted");
  expect(reasons).toContain("invalid-response");
  expect(reasons.filter((reason) => !kebabCase.test(reason))).toEqual([]);
});
