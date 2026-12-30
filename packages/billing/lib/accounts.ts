import type { TenantTransaction } from "@acme/db";
import { z } from "zod";

/** A Dodo customer that was asked for and not confirmed yet: the key and address sent, and when. */
export type CustomerRequest = { key: string; address: string; requestedAt: Date };

const accountSchema = z
  .object({
    dodo_customer_id: z.string().nullable(),
    customer_request_key: z.string().nullable(),
    customer_request_address: z.string().nullable(),
    customer_requested_at: z.date().nullable(),
  })
  .transform((row): { customerId: string | undefined; request: CustomerRequest | undefined } => {
    const {
      customer_request_key: key,
      customer_request_address: address,
      customer_requested_at: requestedAt,
    } = row;
    const complete = key !== null && address !== null && requestedAt !== null;
    return {
      customerId: row.dodo_customer_id ?? undefined,
      request: complete ? { key, address, requestedAt } : undefined,
    };
  });
const requestSchema = z
  .object({ key: z.string(), address: z.string(), requested_at: z.date() })
  .transform((row): CustomerRequest => ({ key: row.key, address: row.address, requestedAt: row.requested_at }));

/** Takes the account lock until the transaction ends, creating the account's row on first use. */
export async function lockAccount(tx: TenantTransaction) {
  await tx.execute(
    "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
  );
  const [row] = await tx.execute(
    `SELECT dodo_customer_id, customer_request_key, customer_request_address, customer_requested_at
      FROM app.billing_accounts WHERE tenant_id = app.current_tenant_id() FOR UPDATE`,
  );
  return accountSchema.parse(row);
}

/**
 * The account's Dodo customer, or the one request for it that every caller repeats. A new request starts when there
 * is none, or when the stored one still has the `spentKey` that Dodo no longer answers.
 */
export async function requestCustomer(
  tx: TenantTransaction,
  { address, now, spentKey }: { address: string; now: Date; spentKey?: string | undefined },
): Promise<{ customerId: string } | { customerId?: undefined; request: CustomerRequest }> {
  const { customerId, request } = await lockAccount(tx);
  if (customerId !== undefined) return { customerId };
  if (request !== undefined && request.key !== spentKey) return { request };
  const [row] = await tx.execute(
    `UPDATE app.billing_accounts
      SET customer_request_key = gen_random_uuid(), customer_request_address = $1, customer_requested_at = $2
      WHERE tenant_id = app.current_tenant_id()
      RETURNING customer_request_key AS key, customer_request_address AS address,
        customer_requested_at AS requested_at`,
    [address, now],
  );
  return { request: requestSchema.parse(row) };
}

/** Stores the account's Dodo customer once and forgets the request. Returns the customer the account keeps. */
export async function saveCustomer(tx: TenantTransaction, customerId: string): Promise<string> {
  const account = await lockAccount(tx);
  if (account.customerId !== undefined) return account.customerId;
  await tx.execute(
    `UPDATE app.billing_accounts
      SET dodo_customer_id = $1, customer_request_key = NULL, customer_request_address = NULL,
        customer_requested_at = NULL
      WHERE tenant_id = app.current_tenant_id()`,
    [customerId],
  );
  return customerId;
}

/** Updates the verified notice address under the account lock and returns the account's Dodo customer ID if set. */
export async function updateNoticeAddress(tx: TenantTransaction, address: string): Promise<string | undefined> {
  const { customerId } = await lockAccount(tx);
  await tx.execute(
    "UPDATE app.billing_accounts SET notice_address = $1 WHERE tenant_id = app.current_tenant_id()",
    [address],
  );
  return customerId;
}

/** Reads the account's verified notice address inside a tenant transaction. */
export async function readNoticeAddress(tx: TenantTransaction): Promise<string | undefined> {
  const [row] = await tx.execute(
    "SELECT notice_address FROM app.billing_accounts WHERE tenant_id = app.current_tenant_id()",
  );
  const address = row?.["notice_address"];
  return typeof address === "string" ? address : undefined;
}
