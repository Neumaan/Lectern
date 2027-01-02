import type { UserId } from "@acme/ids";
import { z } from "zod";
import type { TenantTransaction } from "./pool.d.ts";

const briefRowSchema = z.object({
  text: z.string(),
  version: z.coerce.number().int().positive(),
  expires_at: z.coerce.date(),
});
export type UnfinishedBrief = { text: string; version: number; expiresAt: string };
export type BriefSaveResult = { status: "saved" | "conflict"; brief: UnfinishedBrief | null };

function parseBrief(row: Record<string, unknown> | undefined): UnfinishedBrief | null {
  if (row === undefined) return null;
  const brief = briefRowSchema.parse(row);
  return { text: brief.text, version: brief.version, expiresAt: brief.expires_at.toISOString() };
}

/** Expiry is checked and removed inside the same tenant transaction as the read. */
export async function getUnfinishedBrief(
  tx: TenantTransaction,
  userId: UserId,
  now: Date,
): Promise<UnfinishedBrief | null> {
  await tx.execute(
    `DELETE FROM app.unfinished_briefs
      WHERE tenant_id = app.current_tenant_id() AND user_id = $1 AND expires_at <= $2`,
    [userId, now],
  );
  const [row] = await tx.execute(
    `SELECT text, version, expires_at FROM app.unfinished_briefs
      WHERE tenant_id = app.current_tenant_id() AND user_id = $1 AND expires_at > $2`,
    [userId, now],
  );
  return parseBrief(row);
}

export async function saveUnfinishedBrief(
  tx: TenantTransaction,
  userId: UserId,
  input: { text: string; expectedVersion: number | null; now: Date; lifetimeMs: number; maxLength: number },
): Promise<BriefSaveResult> {
  const text = z.string().max(input.maxLength).parse(input.text);
  await getUnfinishedBrief(tx, userId, input.now);
  const expiresAt = new Date(input.now.getTime() + input.lifetimeMs);
  const [row] =
    input.expectedVersion === null
      ? await tx.execute(
          `INSERT INTO app.unfinished_briefs (tenant_id, user_id, text, saved_at, expires_at)
          VALUES (app.current_tenant_id(), $1, $2, $3, $4)
          ON CONFLICT (tenant_id) DO NOTHING RETURNING text, version, expires_at`,
          [userId, text, input.now, expiresAt],
        )
      : await tx.execute(
          `UPDATE app.unfinished_briefs SET text = $2, saved_at = $3, expires_at = $4, version = DEFAULT
          WHERE tenant_id = app.current_tenant_id() AND user_id = $1 AND version = $5
          RETURNING text, version, expires_at`,
          [userId, text, input.now, expiresAt, input.expectedVersion],
        );
  return row === undefined
    ? { status: "conflict", brief: await getUnfinishedBrief(tx, userId, input.now) }
    : { status: "saved", brief: parseBrief(row) };
}

export async function getCreationGuidance(tx: TenantTransaction, userId: UserId): Promise<boolean> {
  const [row] = await tx.execute(
    `SELECT dismissed FROM app.creation_guidance
      WHERE tenant_id = app.current_tenant_id() AND user_id = $1`,
    [userId],
  );
  return row === undefined ? false : z.object({ dismissed: z.boolean() }).parse(row).dismissed;
}

export async function saveCreationGuidance(
  tx: TenantTransaction,
  userId: UserId,
  dismissed: boolean,
): Promise<void> {
  await tx.execute(
    `INSERT INTO app.creation_guidance (tenant_id, user_id, dismissed)
      VALUES (app.current_tenant_id(), $1, $2)
      ON CONFLICT (tenant_id) DO UPDATE SET dismissed = EXCLUDED.dismissed`,
    [userId, dismissed],
  );
}
