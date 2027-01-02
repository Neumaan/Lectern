import type { TenantTransaction } from "@acme/db";
import { NotFoundFailure, ValidationFailure } from "@acme/errors";
import { z } from "zod";
import { takeCredits } from "./ledger.ts";
import {
  bigintSchema,
  heldStepsSchema,
  type CreditRules,
  type HeldStep,
  type Outcome,
  type Step,
} from "./pricing.ts";

const holdRowSchema = z
  .object({
    id: z.string(),
    action_key: z.string(),
    steps: heldStepsSchema,
    provider_cost_micros_per_credit: bigintSchema,
    minimum_charge_credits: bigintSchema,
    estimate: bigintSchema,
    amount: bigintSchema,
    status: z.enum(["open", "unknown", "settled", "released"]),
    deadline: z.date(),
    charge: bigintSchema.nullable(),
  })
  .transform((row) => ({
    id: row.id,
    actionKey: row.action_key,
    steps: row.steps,
    providerCostMicrosPerCredit: row.provider_cost_micros_per_credit,
    minimumChargeCredits: row.minimum_charge_credits,
    estimate: row.estimate,
    amount: row.amount,
    status: row.status,
    deadline: row.deadline,
    charge: row.charge ?? undefined,
  }));
export type Hold = z.infer<typeof holdRowSchema>;

const columns = `id, action_key, steps, provider_cost_micros_per_credit, minimum_charge_credits, estimate, amount,
  status, deadline, charge`;

export async function findHold(tx: TenantTransaction, actionKey: string): Promise<Hold | undefined> {
  const [row] = await tx.execute(
    `SELECT ${columns} FROM app.credit_holds WHERE tenant_id = app.current_tenant_id() AND action_key = $1`,
    [actionKey],
  );
  return row === undefined ? undefined : holdRowSchema.parse(row);
}

/** The action's hold. Call it after `openWallet`, which has already released it when its deadline passed. */
export async function requireHold(tx: TenantTransaction, actionKey: string): Promise<Hold> {
  const hold = await findHold(tx, actionKey);
  if (hold === undefined) throw new NotFoundFailure({ code: "NOT_FOUND" });
  return hold;
}

type NewHold = { actionKey: string; steps: readonly Step[]; estimate: number; amount: number };

/** Records the approved terms and takes the credits. The caller has checked that there are enough. */
export async function placeHold(
  tx: TenantTransaction,
  hold: NewHold,
  rules: CreditRules,
  now: Date,
): Promise<Hold> {
  const [row] = await tx.execute(
    `INSERT INTO app.credit_holds
        (tenant_id, action_key, steps, settings_version, provider_cost_micros_per_credit, minimum_charge_credits,
          estimate_margin_percent, unknown_cost_hold_hours, estimate, amount, created_at, deadline)
      VALUES (app.current_tenant_id(), $1, $2::jsonb, $3, $4, $5, $6, $7, $8, $9, $10::timestamptz,
        $10::timestamptz + make_interval(hours => $7::bigint::integer))
      RETURNING ${columns}`,
    [
      hold.actionKey,
      JSON.stringify(hold.steps),
      rules.version,
      rules.providerCostMicrosPerCredit,
      rules.minimumChargeCredits,
      rules.estimateMarginPercent,
      rules.unknownCostHoldHours,
      hold.estimate,
      hold.amount,
      now,
    ],
  );
  const placed = holdRowSchema.parse(row);
  await takeCredits(tx, "hold", placed.amount, { now, holdId: placed.id });
  return placed;
}

async function saveSteps(tx: TenantTransaction, hold: Hold, steps: readonly HeldStep[]): Promise<void> {
  await tx.execute(
    "UPDATE app.credit_holds SET steps = $2::jsonb WHERE tenant_id = app.current_tenant_id() AND id = $1",
    [hold.id, JSON.stringify(steps)],
  );
}

/** Restarts the unknown-cost deadline from `now`, for a step that starts or a cost that turns out unknown. */
export async function restartDeadline(
  tx: TenantTransaction,
  hold: Hold,
  status: "open" | "unknown",
  now: Date,
): Promise<void> {
  await tx.execute(
    `UPDATE app.credit_holds
      SET status = $2, deadline = $3::timestamptz + make_interval(hours => unknown_cost_hold_hours::integer)
      WHERE tenant_id = app.current_tenant_id() AND id = $1`,
    [hold.id, status, now],
  );
}

/** Marks a step started. Marking it again keeps its first start and the deadline that came with it. */
export async function markStarted(tx: TenantTransaction, hold: Hold, stepKey: string, now: Date): Promise<void> {
  const step = hold.steps.find((candidate) => candidate.key === stepKey);
  if (step === undefined) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["step"] });
  if (step.startedAt !== undefined) return;
  const started = { ...step, startedAt: now.toISOString() };
  await saveSteps(
    tx,
    hold,
    hold.steps.map((candidate) => (candidate === step ? started : candidate)),
  );
  await restartDeadline(tx, hold, "open", now);
}

/** Records what the provider reported for each step. On a closed hold this is only Lectern's own cost record. */
export async function recordUsage(
  tx: TenantTransaction,
  hold: Hold,
  usage: NonNullable<Outcome["usage"]>,
): Promise<Hold> {
  if (usage.length === 0) return hold;
  const reported = new Map(usage.map(({ step, costMicros }) => [step, costMicros]));
  const known = new Set(hold.steps.map((step) => step.key));
  if (usage.some(({ step }) => !known.has(step))) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["usage"] });
  }
  const steps = hold.steps.map((step) => ({
    ...step,
    reportedCostMicros: reported.get(step.key) ?? step.reportedCostMicros,
  }));
  await saveSteps(tx, hold, steps);
  return { ...hold, steps };
}
