import type { Database, TenantTransaction } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import { computeRetryDelayMs } from "@acme/http";
import type { TenantId } from "@acme/ids";
import type { createLogger } from "@acme/logger";
import { z } from "zod";
import { sendEmail, type BrevoSettings } from "./brevo.ts";
import { noticeMessageSchema, renderNotice, type NoticeMessage, type NoticeSettings } from "./notices.ts";

export type EmailOptions = {
  database: Pick<Database, "withTenant">;
  /** Without Brevo settings, messages are queued and wait. */
  brevo: BrevoSettings | undefined;
  /** The `emailDelivery` limits. */
  delivery: { maxAttempts: number; baseRetryMs: number; maxRetryMs: number; claimMs: number };
  now: () => Date;
  logger: Pick<ReturnType<typeof createLogger>, "info" | "warn">;
};

type DeliverOptions = {
  notices: NoticeSettings;
  /** Reads the tenant's notice address. It runs in the transaction that claims each message. */
  address: (tx: TenantTransaction) => Promise<string | undefined>;
};

const queueSql = `INSERT INTO app.email_messages (tenant_id, message_key, notice, "values", next_attempt_at, created_at)
  VALUES (app.current_tenant_id(), $1, $2, $3::jsonb, $4, $4)
  ON CONFLICT (tenant_id, message_key) DO NOTHING
  RETURNING id`;

// Moving the due time forward is the claim. If this instance dies, the message is due again when the claim ends.
const claimSql = `UPDATE app.email_messages SET attempts = attempts + 1, next_attempt_at = $2
  WHERE id = (
    SELECT id FROM app.email_messages
    WHERE tenant_id = app.current_tenant_id() AND status = 'pending' AND next_attempt_at <= $1
    ORDER BY next_attempt_at, id LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING id, message_key, notice, "values", attempts::int AS attempts, send_key`;

// The attempt number proves that the claim is still this instance's.
const stillClaimed = "tenant_id = app.current_tenant_id() AND id = $1 AND attempts = $2 AND status = 'pending'";
const settleSql = `UPDATE app.email_messages SET status = $3, settled_at = $4 WHERE ${stillClaimed}`;
const postponeSql = `UPDATE app.email_messages SET next_attempt_at = $3,
  send_key = CASE WHEN $4::boolean THEN gen_random_uuid() ELSE send_key END WHERE ${stillClaimed}`;

const nextDueSql = `SELECT min(next_attempt_at) AS due FROM app.email_messages
  WHERE tenant_id = app.current_tenant_id() AND status = 'pending'`;

const claimedRowSchema = z.object({
  id: z.string(),
  message_key: z.string(),
  notice: z.string(),
  values: z.unknown(),
  attempts: z.int(),
  send_key: z.string(),
});
const nextDueSchema = z.tuple([z.object({ due: z.date().nullable() })]);

type Claimed = { row: z.infer<typeof claimedRowSchema>; address: string | undefined };
type Attempt = {
  outcome: "sent" | "switched_off" | "exhausted" | "no_address" | "unrenderable" | "refused" | "unanswered";
  httpStatus?: number;
};

const finalStatus: Partial<Record<Attempt["outcome"], "sent" | "skipped">> = {
  sent: "sent",
  switched_off: "skipped",
};

async function queue(tx: TenantTransaction, message: NoticeMessage, notices: NoticeSettings, now: Date) {
  const parsed = noticeMessageSchema.safeParse(message);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join("."));
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields });
  }
  const { key, notice, values } = parsed.data;
  if (!notices[notice].enabled) return false;
  const inserted = await tx.execute(queueSql, [key, notice, JSON.stringify(values), now]);
  return inserted.length > 0;
}

function render(row: Claimed["row"], notices: NoticeSettings) {
  const message = noticeMessageSchema.safeParse({ key: row.message_key, notice: row.notice, values: row.values });
  if (!message.success) return "unrenderable";
  if (!notices[message.data.notice].enabled) return "switched_off";
  try {
    return renderNotice(message.data, notices);
  } catch (error) {
    if (error instanceof RangeError) return "unrenderable";
    throw error;
  }
}

async function attempt(
  { row, address }: Claimed,
  notices: NoticeSettings,
  brevo: BrevoSettings,
  maxAttempts: number,
): Promise<Attempt> {
  if (row.attempts > maxAttempts) return { outcome: "exhausted" };
  const content = render(row, notices);
  if (typeof content === "string") return { outcome: content };
  if (address === undefined) return { outcome: "no_address" };
  return sendEmail(brevo, { to: address, sendKey: row.send_key, ...content });
}

function claim({ database, delivery, now }: EmailOptions, tenantId: TenantId, address: DeliverOptions["address"]) {
  return database.withTenant(tenantId, async (tx): Promise<Claimed | undefined> => {
    const at = now();
    const [row] = await tx.execute(claimSql, [at, new Date(at.getTime() + delivery.claimMs)]);
    return row && { row: claimedRowSchema.parse(row), address: await address(tx) };
  });
}

/** Stores what happened and logs it without the address, the wording or its values. */
async function record(
  { database, delivery, now, logger }: EmailOptions,
  tenantId: TenantId,
  row: Claimed["row"],
  { outcome, httpStatus }: Attempt,
) {
  const status = finalStatus[outcome] ?? (row.attempts < delivery.maxAttempts ? "pending" : "failed");
  const at = now();
  const delayMs = computeRetryDelayMs({
    attempt: row.attempts,
    baseMs: delivery.baseRetryMs,
    maxMs: delivery.maxRetryMs,
    random: () => 1,
  });
  // An unanswered send keeps its key, so Brevo can drop the repeat. A refused one needs a key Brevo has not seen.
  const [sql, values] =
    status === "pending"
      ? [postponeSql, [new Date(at.getTime() + delayMs), outcome === "refused"]]
      : [settleSql, [status, at]];
  await database.withTenant(tenantId, (tx) => tx.execute(sql, [row.id, row.attempts, ...values]));
  const entry = { messageKey: row.message_key, notice: row.notice, outcome, status, httpStatus };
  if (finalStatus[outcome]) logger.info(entry, "Email settled");
  else logger.warn(entry, "Email not sent");
}

export function createEmail(options: EmailOptions) {
  const { database, brevo, delivery, now } = options;
  return {
    /**
     * Queues a message in the caller's transaction, so it exists only if its cause does. Returns false when the
     * key was queued before or the notice is switched off.
     */
    queue: (tx: TenantTransaction, message: NoticeMessage, notices: NoticeSettings) =>
      queue(tx, message, notices, now()),

    /**
     * Sends every message of one tenant that is due, outside any transaction, then returns when the next one is
     * due. A send that got no answer is repeated, so a message can arrive twice.
     */
    async deliver(tenantId: TenantId, { notices, address }: DeliverOptions): Promise<Date | undefined> {
      if (brevo === undefined) return undefined;
      let claimed = await claim(options, tenantId, address);
      while (claimed !== undefined) {
        const result = await attempt(claimed, notices, brevo, delivery.maxAttempts);
        await record(options, tenantId, claimed.row, result);
        claimed = await claim(options, tenantId, address);
      }
      const [{ due }] = nextDueSchema.parse(await database.withTenant(tenantId, (tx) => tx.execute(nextDueSql)));
      return due ?? undefined;
    },
  };
}
