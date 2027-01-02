import type { provisionedAccounts } from "../account-fixture.ts";
import {
  seedBillingOrderRow,
  seedPaymentRow,
  seedSubscriptionRow,
  seedTermRow,
  type SeedOrderInput,
  type SeedPaymentInput,
} from "../billing-test-seed.ts";

export type InvoiceAccount = Awaited<ReturnType<ReturnType<typeof provisionedAccounts>>>;

export const baseTime = new Date("2026-12-01T10:00:00.000Z");
export const at = (minutesAgo: number) => new Date(baseTime.getTime() - minutesAgo * 60_000);

export function seedOrder(
  account: InvoiceAccount,
  input: Omit<SeedOrderInput, "status"> & { status?: "open" | "paid" | "closed" },
): Promise<string> {
  return account.database.withTenant(account.tenantId, (tx) =>
    seedBillingOrderRow(tx, { ...input, status: input.status ?? "paid" }),
  );
}

export function seedPayment(account: InvoiceAccount, input: SeedPaymentInput): Promise<void> {
  return account.database.withTenant(account.tenantId, (tx) =>
    seedPaymentRow(tx, { ...input, taxCents: input.taxCents ?? null, currency: input.currency ?? "usd" }),
  );
}

export async function seedSubscriptionTerm(
  account: InvoiceAccount,
  input: {
    orderId: string;
    subscriptionId: string;
    paymentId: string;
    planKey: string;
    intervalMonths: number;
    usdCents: number;
    monthlyCredits: number;
    productId: string;
    startsAt: Date;
    endsAt: Date;
  },
): Promise<void> {
  await account.database.withTenant(account.tenantId, async (tx) => {
    const subId = await seedSubscriptionRow(tx, {
      orderId: input.orderId,
      dodoSubscriptionId: input.subscriptionId,
      createdAt: input.startsAt,
    });
    await seedTermRow(tx, { ...input, subscriptionId: subId });
  });
}
