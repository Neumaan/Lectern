import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { availableIn, openWallet, unspentBatches } from "./ledger.ts";
import { bigintSchema } from "./pricing.ts";

const pendingHoldSchema = z.object({
  amount: bigintSchema,
  status: z.enum(["open", "unknown"]),
  deadline: z.date(),
});

/** The balance after overdue holds are released and old credits expired. `checking` lists holds of unknown cost. */
export async function readWallet(tx: TenantTransaction, now: Date) {
  await openWallet(tx, now);
  const batches = await unspentBatches(tx);
  const rows = await tx.execute(
    `SELECT amount, status, deadline FROM app.credit_holds
      WHERE tenant_id = app.current_tenant_id() AND status IN ('open', 'unknown') ORDER BY deadline, id`,
  );
  const holds = rows.map((row) => pendingHoldSchema.parse(row));
  return {
    available: availableIn(batches, now),
    held: holds.reduce((sum, hold) => sum + hold.amount, 0),
    checking: holds
      .filter((hold) => hold.status === "unknown")
      .map(({ amount, deadline }) => ({ credits: amount, until: deadline })),
    batches: batches.map((batch) => ({
      source: batch.source_kind,
      credits: batch.amount,
      remaining: batch.remaining,
      startsAt: batch.starts_at,
      expiresAt: batch.expires_at,
      frozen: batch.frozen_at !== null,
    })),
  };
}

const historyRowSchema = z
  .object({
    id: z.string(),
    kind: z.enum(["grant", "hold", "release", "charge", "expiry", "reversal", "correction"]),
    amount: bigintSchema,
    created_at: z.date(),
    reason: z.string().nullable(),
    source_kind: z.enum(["plan", "upgrade", "pack", "correction"]),
    expires_at: z.date(),
    action_key: z.string().nullable(),
    estimate: bigintSchema.nullable(),
    charge: bigintSchema.nullable(),
  })
  .transform((row) => ({
    id: row.id,
    kind: row.kind,
    amount: row.amount,
    at: row.created_at,
    reason: row.reason ?? undefined,
    batch: { source: row.source_kind, expiresAt: row.expires_at },
    action:
      row.action_key === null || row.estimate === null
        ? undefined
        : { key: row.action_key, estimate: row.estimate, charge: row.charge ?? undefined },
  }));

/** One page of the ledger, newest first. Pass a page's `next` as `before` to read the following one. */
export async function readHistory(tx: TenantTransaction, page: { limit: number; before?: string | undefined }) {
  const rows = await tx.execute(
    `SELECT entry.id, entry.kind, entry.amount, entry.created_at, entry.reason, batch.source_kind,
        batch.expires_at, hold.action_key, hold.estimate, hold.charge
      FROM app.credit_entries AS entry
      JOIN app.credit_grants AS batch ON batch.tenant_id = entry.tenant_id AND batch.id = entry.grant_id
      LEFT JOIN app.credit_holds AS hold ON hold.tenant_id = entry.tenant_id AND hold.id = entry.hold_id
      WHERE entry.tenant_id = app.current_tenant_id() AND ($1::uuid IS NULL OR entry.id < $1)
      ORDER BY entry.id DESC LIMIT $2`,
    [page.before ?? null, page.limit + 1],
  );
  const entries = rows.slice(0, page.limit).map((row) => historyRowSchema.parse(row));
  return { entries, next: rows.length > page.limit ? entries.at(-1)?.id : undefined };
}
