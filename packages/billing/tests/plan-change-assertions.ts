import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { expect } from "vitest";
import { readSubscriptionState, readWallet } from "../index.ts";

/** Reads the current subscription state inside the tenant context. */
export function readSubState(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  now: Date,
  graceDays = 7,
) {
  return database.withTenant(tenantId, (tx) => readSubscriptionState(tx, { graceDays, now }));
}

/** Reads the single subscription_terms summary row for a tenant. */
export async function readSingleTerm(database: Pick<Database, "withTenant">, tenantId: TenantId) {
  const [term] = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      "SELECT plan_key, usd_cents::int AS usd_cents, monthly_credits::int AS credits FROM app.subscription_terms",
    ),
  );
  return term;
}

/** Asserts payment-failure side effects: refusal, scheduled-change delete call, wallet, and pending row. */
export async function assertFailedUpgrade(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: {
    subDodoId: string;
    requests: readonly { method: string; path: string }[];
    now: Date;
    result: unknown;
    expectedCredits?: number;
  },
) {
  expect(input.result).toEqual({ status: "refused", reason: "payment_failed" });
  const deletePath = `/subscriptions/${input.subDodoId}/change-plan/scheduled`;
  expect(input.requests.some((req) => req.method === "DELETE" && req.path === deletePath)).toBe(true);
  const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, input.now));
  expect(wallet.available).toBe(input.expectedCredits ?? 200);
  const [pendingRow] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT status, action_url FROM app.pending_plan_changes"),
  );
  expect(pendingRow).toEqual({ status: "failed", action_url: null });
  return readSubState(database, tenantId, input.now);
}

/** Asserts action-required upgrade state: returned link, unchanged starter plan, and pending row. */
export async function assertActionRequired(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { now: Date; result: unknown; paymentLink: string; paymentId: string; expectedCredits?: number },
) {
  expect(input.result).toEqual({ status: "action_required", url: input.paymentLink });
  const sub = await readSubState(database, tenantId, input.now);
  expect(sub.planKey).toBe("starter");
  if (input.expectedCredits !== undefined) {
    expect((await database.withTenant(tenantId, (tx) => readWallet(tx, input.now))).available).toBe(
      input.expectedCredits,
    );
  }
  const [pendingRow] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT status, action_url, dodo_payment_id FROM app.pending_plan_changes"),
  );
  expect(pendingRow).toEqual({
    status: "requires_action",
    action_url: input.paymentLink,
    dodo_payment_id: input.paymentId,
  });
}
