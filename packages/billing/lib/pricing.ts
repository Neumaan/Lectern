import { ValidationFailure } from "@acme/errors";
import { z } from "zod";

/** The credit rules of one published settings version. */
export type CreditRules = {
  version: number;
  providerCostMicrosPerCredit: number;
  minimumChargeCredits: number;
  estimateMarginPercent: number;
  unknownCostHoldHours: number;
};

/** One provider call of an action, with its expected cost in millionths of a dollar. */
export type Step = { key: string; expectedCostMicros: number };

/** A bigint column, which Postgres returns as text. */
export const bigintSchema = z.coerce.number().pipe(z.int());

const micros = z.int().nonnegative();
export const heldStepsSchema = z.array(
  z.object({
    key: z.string(),
    expectedCostMicros: micros,
    startedAt: z.iso.datetime().optional(),
    reportedCostMicros: micros.optional(),
  }),
);
export type HeldStep = z.infer<typeof heldStepsSchema>[number];

const outcomeSchema = z.object({
  result: z.enum(["completed", "failed_without_cost", "failed_with_cost", "failed_unknown_cost", "cancelled"]),
  usage: z.array(z.object({ step: z.string(), costMicros: micros })).default([]),
});
/** How an action ended, and what the provider reported for each step so far. */
export type Outcome = z.input<typeof outcomeSchema>;

const stepsSchema = z
  .array(z.strictObject({ key: z.string().min(1), expectedCostMicros: micros }))
  .min(1)
  .refine((steps) => new Set(steps.map((step) => step.key)).size === steps.length);

function parse<T>(schema: z.ZodType<T>, input: unknown, field: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [field] });
}

export const parseOutcome = (outcome: Outcome) => parse(outcomeSchema, outcome, "outcome");

type Rate = Pick<CreditRules, "providerCostMicrosPerCredit" | "minimumChargeCredits">;

/** Whole-number division rounded up, exact for every safe integer. */
function divideUp(value: number, by: number): number {
  const rest = value % by;
  return (value - rest) / by + (rest > 0 ? 1 : 0);
}

const toCredits = (costMicros: number, rate: Rate) =>
  Math.max(rate.minimumChargeCredits, divideUp(costMicros, rate.providerCostMicrosPerCredit));

/** The Estimate, and the higher amount the owner approves: the Estimate plus the margin. */
export function quoteSteps(steps: readonly Step[], rules: CreditRules): { estimate: number; amount: number } {
  const expected = parse(stepsSchema, steps, "steps").reduce((sum, step) => sum + step.expectedCostMicros, 0);
  const estimate = toCredits(expected, rules);
  return { estimate, amount: divideUp(estimate * (100 + rules.estimateMarginPercent), 100) };
}

const isStarted = (step: HeldStep) => step.startedAt !== undefined;

export const hasUsage = (steps: readonly HeldStep[]) =>
  steps.some((step) => isStarted(step) && step.reportedCostMicros !== undefined);

/** The settlement table. Steps that never started are free, and usage of all started steps is rounded once. */
export function priceOutcome(
  hold: Rate & { estimate: number; amount: number; steps: readonly HeldStep[] },
  result: Outcome["result"],
): { charge: number; excess: number } {
  if (result === "failed_without_cost") return { charge: 0, excess: 0 };
  if (result !== "cancelled" && !hasUsage(hold.steps)) return { charge: hold.estimate, excess: 0 };
  const cost = hold.steps
    .filter(isStarted)
    .reduce((sum, step) => sum + (step.reportedCostMicros ?? step.expectedCostMicros), 0);
  const credits = cost === 0 ? 0 : toCredits(cost, hold);
  const charge = Math.min(credits, hold.amount);
  return { charge, excess: credits - charge };
}
