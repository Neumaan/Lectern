import { randomUUID } from "node:crypto";
import type { Database } from "@acme/db";
import { UpstreamFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { requestCustomer, saveCustomer, updateNoticeAddress, type CustomerRequest } from "./accounts.ts";
import { changeDodo, isKeyKept, readDodo, requestDodo, type DodoSettings } from "./dodo-client.ts";
import { safeDodoId } from "./dodo-records.ts";

export type DodoWriter = {
  database: Pick<Database, "withTenant">;
  dodo: DodoSettings;
  now: () => Date;
};

// Source: https://docs.dodopayments.com/api-reference/customers/create-customer.md
const customerSchema = z.object({
  customer_id: z.string().min(1).max(255),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
const customerPageSize = 100;

/** Dodo requires a name. The address stands in for it, so Lectern shares no more than it must. */
function postCustomer(dodo: DodoSettings, tenantId: TenantId, { key, address }: CustomerRequest) {
  return changeDodo(dodo, {
    method: "POST",
    path: "/customers",
    json: { email: address, name: address, metadata: { tenant_id: tenantId } },
    idempotencyKey: key,
    schema: customerSchema,
  });
}

/** Source: https://docs.dodopayments.com/api-reference/customers/get-customers.md */
async function findCustomer(dodo: DodoSettings, tenantId: TenantId, address: string) {
  const query = new URLSearchParams({ email: address, page_size: String(customerPageSize) });
  const { items } = await readDodo(dodo, {
    path: `/customers?${query.toString()}`,
    schema: z.object({ items: z.array(customerSchema) }),
  });
  return items.find((customer) => customer.metadata["tenant_id"] === tenantId);
}

/**
 * The account's one Dodo customer, created with `address` on first use. A repeated call sends the stored request
 * again. Once its key cannot tell whether Dodo made the customer, it looks for the customer before a new request.
 */
export async function ensureCustomer(
  { database, dodo, now }: DodoWriter,
  tenantId: TenantId,
  address: string,
): Promise<string> {
  const save = (customer: { customer_id: string }) =>
    database.withTenant(tenantId, (tx) => saveCustomer(tx, customer.customer_id));
  const ask = (spentKey?: string) =>
    database.withTenant(tenantId, (tx) => requestCustomer(tx, { address, now: now(), spentKey }));

  const first = await ask();
  await database.withTenant(tenantId, (tx) => updateNoticeAddress(tx, address));
  if (first.customerId !== undefined) return first.customerId;
  const created = isKeyKept(first.request.requestedAt, now())
    ? await postCustomer(dodo, tenantId, first.request)
    : undefined;
  if (created !== undefined) return save(created);

  const found = await findCustomer(dodo, tenantId, first.request.address);
  if (found !== undefined) return save(found);
  const second = await ask(first.request.key);
  if (second.customerId !== undefined) return second.customerId;
  const recreated = await postCustomer(dodo, tenantId, second.request);
  if (recreated === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  return save(recreated);
}

/**
 * Stores the verified notice address for the account and updates its Dodo customer when one exists.
 * Source: https://docs.dodopayments.com/api-reference/customers/patch-customers.md
 */
export async function syncCustomerAddress(
  { database, dodo }: Pick<DodoWriter, "database"> & { dodo: DodoSettings | undefined },
  tenantId: TenantId,
  address: string,
): Promise<{ synced: boolean }> {
  const customerId = await database.withTenant(tenantId, (tx) => updateNoticeAddress(tx, address));
  if (customerId === undefined || dodo === undefined) return { synced: true };
  if (!safeDodoId(customerId)) return { synced: false };
  const result = await requestDodo(dodo, {
    method: "PATCH",
    path: `/customers/${customerId}`,
    json: { email: address, name: address },
    idempotencyKey: randomUUID(),
    schema: customerSchema,
  });
  return { synced: result.isOk() };
}
