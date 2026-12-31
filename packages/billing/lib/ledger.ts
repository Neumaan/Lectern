import type { TenantTransaction } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import { z } from "zod";
import { lockAccount } from "./accounts.ts";
import { grantDueAnnualMonths } from "./annual-grants.ts";
import { bigintSchema } from "./pricing.ts";

export type NewGrant = {
  source: "plan" | "upgrade" | "pack";
  /** What the grant is unique by: the subscription and credit month, or the payment. */
  key: string;
  credits: number;
  startsAt: Date;
  expiresAt: Date;
  paymentId?: string | undefined;
};

export type Correction = {
  key: string;
  /** Above zero adds a batch that needs an expiry. Below zero removes available credits. */
  credits: number;
  expiresAt?: Date | undefined;
  reason: string;
  operator: string;
};

export type CorrectionResult =
  | { status: "corrected" | "repeated" }
  | { status: "refused"; available: number; needed: number };

type Move = {
  kind: "grant" | "hold" | "release" | "charge" | "expiry" | "reversal" | "correction";
  amount: number;
};
type Context = { now: Date; holdId?: string; correction?: Correction };

const batchSchema = z.object({
  id: z.string(),
  source_kind: z.enum(["plan", "upgrade", "pack", "correction"]),
  amount: bigintSchema,
  remaining: bigintSchema,
  starts_at: z.date(),
  expires_at: z.date(),
  frozen_at: z.date().nullable(),
});
type Batch = z.infer<typeof batchSchema>;

const allocationSchema = z.object({
  grant_id: z.string(),
  held: bigintSchema,
  expired: z.boolean(),
  reversed: z.boolean(),
});
const idSchema = z.object({ id: z.string() });
const remainderSchema = z.object({ id: z.string(), remaining: bigintSchema });

/** The only statement that changes a balance. It moves a grant and appends the entries that explain it. */
async function post(tx: TenantTransaction, grantId: string, moves: readonly Move[], context: Context) {
  const { now, holdId, correction } = context;
  await tx.execute(
    `WITH moves AS (
      SELECT * FROM unnest($2::text[], $3::bigint[]) WITH ORDINALITY AS move (kind, amount, position)
    ), moved AS (
      UPDATE app.credit_grants SET remaining = remaining + (SELECT sum(moves.amount) FROM moves)
        WHERE tenant_id = app.current_tenant_id() AND id = $1
        RETURNING id
    )
    INSERT INTO app.credit_entries
        (tenant_id, grant_id, hold_id, kind, amount, correction_key, reason, operator, created_at)
      SELECT app.current_tenant_id(), moved.id,
        CASE WHEN moves.kind IN ('hold', 'release', 'charge') THEN $4::uuid END,
        moves.kind, moves.amount, $5, $6, $7, $8
      FROM moved CROSS JOIN moves ORDER BY moves.position`,
    [
      grantId,
      moves.map((move) => move.kind),
      moves.map((move) => move.amount),
      holdId ?? null,
      correction?.key ?? null,
      correction?.reason ?? null,
      correction?.operator ?? null,
      now,
    ],
  );
}

/** Closes a hold: charges its soonest-expiring credits and returns the rest to the grants they came from. */
export async function closeHold(
  tx: TenantTransaction,
  holdId: string,
  result: { status: "settled" | "released"; charge: number; excess: number },
  now: Date,
): Promise<void> {
  const rows = await tx.execute(
    `SELECT entry.grant_id, -entry.amount AS held, batch.expires_at <= $2 AS expired,
        batch.reversed_at IS NOT NULL AS reversed
      FROM app.credit_entries AS entry
      JOIN app.credit_grants AS batch ON batch.tenant_id = entry.tenant_id AND batch.id = entry.grant_id
      WHERE entry.tenant_id = app.current_tenant_id() AND entry.hold_id = $1 AND entry.kind = 'hold'
      ORDER BY entry.id`,
    [holdId, now],
  );
  let owed = result.charge;
  for (const row of rows) {
    const { grant_id: grantId, held, expired, reversed } = allocationSchema.parse(row);
    const charged = Math.min(held, owed);
    owed -= charged;
    const moves: Move[] = [{ kind: "release", amount: held }];
    if (charged > 0) moves.push({ kind: "charge", amount: -charged });
    if (held > charged && reversed) moves.push({ kind: "reversal", amount: charged - held });
    else if (held > charged && expired) moves.push({ kind: "expiry", amount: charged - held });
    await post(tx, grantId, moves, { now, holdId });
  }
  await tx.execute(
    `UPDATE app.credit_holds SET status = $2, charge = $3, excess = $4, closed_at = $5
      WHERE tenant_id = app.current_tenant_id() AND id = $1`,
    [holdId, result.status, result.charge, result.excess, now],
  );
}

/** Locks the account, releases holds past their deadline, expires old credits and grants due annual months. */
export async function openWallet(tx: TenantTransaction, now: Date): Promise<void> {
  await lockAccount(tx);
  const overdue = await tx.execute(
    `SELECT id FROM app.credit_holds
      WHERE tenant_id = app.current_tenant_id() AND status IN ('open', 'unknown') AND deadline <= $1
      ORDER BY deadline, id`,
    [now],
  );
  for (const row of overdue) {
    await closeHold(tx, idSchema.parse(row).id, { status: "released", charge: 0, excess: 0 }, now);
  }
  const expired = await tx.execute(
    `SELECT id, remaining FROM app.credit_grants
      WHERE tenant_id = app.current_tenant_id() AND remaining > 0 AND expires_at <= $1
      ORDER BY expires_at, id`,
    [now],
  );
  for (const row of expired) {
    const { id, remaining } = remainderSchema.parse(row);
    await post(tx, id, [{ kind: "expiry", amount: -remaining }], { now });
  }
  await grantDueAnnualMonths(tx, now, async (grant) => {
    const id = await insertGrant(tx, grant, now);
    if (id === undefined) return;
    await post(tx, id, [{ kind: "grant", amount: grant.credits }], { now });
    if (grant.frozen) {
      await tx.execute(
        "UPDATE app.credit_grants SET frozen_at = $2 WHERE tenant_id = app.current_tenant_id() AND id = $1",
        [id, now],
      );
    }
  });
}

/** Batches with credits left, in spending order: earliest expiry first, then the oldest. */
export async function unspentBatches(tx: TenantTransaction): Promise<Batch[]> {
  const rows = await tx.execute(
    `SELECT id, source_kind, amount, remaining, starts_at, expires_at, frozen_at FROM app.credit_grants
      WHERE tenant_id = app.current_tenant_id() AND remaining > 0
      ORDER BY expires_at, created_at, id`,
  );
  return rows.map((row) => batchSchema.parse(row));
}

const isUsable = (batch: Batch, now: Date) => batch.frozen_at === null && batch.starts_at <= now;

/** The credits in these batches that can be spent now. */
export function availableIn(batches: readonly Batch[], now: Date): number {
  return batches.filter((batch) => isUsable(batch, now)).reduce((sum, batch) => sum + batch.remaining, 0);
}

/** Takes available credits in spending order. The caller has checked that there are enough. */
export async function takeCredits(
  tx: TenantTransaction,
  kind: "hold" | "correction",
  credits: number,
  context: Context,
): Promise<void> {
  let left = credits;
  for (const batch of await unspentBatches(tx)) {
    if (left === 0) break;
    if (!isUsable(batch, context.now)) continue;
    const taken = Math.min(batch.remaining, left);
    left -= taken;
    await post(tx, batch.id, [{ kind, amount: -taken }], context);
  }
}

type GrantRow = Omit<NewGrant, "source"> & { source: Batch["source_kind"] };

/** Inserts an empty batch, or returns undefined when its source already has one. */
async function insertGrant(tx: TenantTransaction, grant: GrantRow, now: Date): Promise<string | undefined> {
  const [row] = await tx.execute(
    `INSERT INTO app.credit_grants
        (tenant_id, source_kind, source_key, amount, remaining, starts_at, expires_at, dodo_payment_id, created_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, 0, $4, $5, $6, $7)
      ON CONFLICT (tenant_id, source_kind, source_key) DO NOTHING RETURNING id`,
    [grant.source, grant.key, grant.credits, grant.startsAt, grant.expiresAt, grant.paymentId ?? null, now],
  );
  return row === undefined ? undefined : idSchema.parse(row).id;
}

/** Grants a batch once per source key. Returns false, and changes nothing, when that key was granted before. */
export async function grantCredits(tx: TenantTransaction, grant: NewGrant, now: Date): Promise<boolean> {
  await openWallet(tx, now);
  const id = await insertGrant(tx, grant, now);
  if (id === undefined) return false;
  await post(tx, id, [{ kind: "grant", amount: grant.credits }], { now });
  return true;
}

/** Freezes or unfreezes the unused credits of one payment. They keep expiring, and repeating changes nothing. */
export async function setPaymentFrozen(
  tx: TenantTransaction,
  paymentId: string,
  frozen: boolean,
  now: Date,
): Promise<void> {
  await openWallet(tx, now);
  await tx.execute(
    `UPDATE app.credit_grants SET frozen_at = CASE WHEN $2 THEN COALESCE(frozen_at, $3) END
      WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1`,
    [paymentId, frozen, now],
  );
}

/** Removes the unused credits of one payment for good. Its held credits go when their hold returns them. */
export async function reversePayment(tx: TenantTransaction, paymentId: string, now: Date): Promise<void> {
  await openWallet(tx, now);
  const rows = await tx.execute(
    `SELECT id, remaining FROM app.credit_grants
      WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1 AND remaining > 0
      ORDER BY expires_at, id`,
    [paymentId],
  );
  for (const row of rows) {
    const { id, remaining } = remainderSchema.parse(row);
    await post(tx, id, [{ kind: "reversal", amount: -remaining }], { now });
  }
  await tx.execute(
    `UPDATE app.credit_grants SET reversed_at = COALESCE(reversed_at, $2)
      WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1`,
    [paymentId, now],
  );
}

async function addCorrection(tx: TenantTransaction, correction: Correction, now: Date): Promise<void> {
  const { key, credits, expiresAt } = correction;
  if (expiresAt === undefined || expiresAt <= now) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["expiresAt"] });
  }
  const id = await insertGrant(tx, { source: "correction", key, credits, startsAt: now, expiresAt }, now);
  if (id === undefined) return;
  await post(tx, id, [{ kind: "correction", amount: credits }], { now, correction });
}

/** Adds or removes credits once per key, with who and why. Removing more than is available changes nothing. */
export async function correctCredits(
  tx: TenantTransaction,
  correction: Correction,
  now: Date,
): Promise<CorrectionResult> {
  if (!Number.isInteger(correction.credits) || correction.credits === 0) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["credits"] });
  }
  await openWallet(tx, now);
  const earlier = await tx.execute(
    "SELECT 1 FROM app.credit_entries WHERE tenant_id = app.current_tenant_id() AND correction_key = $1 LIMIT 1",
    [correction.key],
  );
  if (earlier.length > 0) return { status: "repeated" };
  if (correction.credits > 0) {
    await addCorrection(tx, correction, now);
    return { status: "corrected" };
  }
  const needed = -correction.credits;
  const available = availableIn(await unspentBatches(tx), now);
  if (available < needed) return { status: "refused", available, needed };
  await takeCredits(tx, "correction", needed, { now, correction });
  return { status: "corrected" };
}
