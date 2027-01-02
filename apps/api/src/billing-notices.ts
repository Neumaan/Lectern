import {
  maybeQueueLowCreditNotice,
  queuePackExpiryReminders,
  readNoticeAddress,
  type PriceChangingEmailPayload,
  type ReminderNotice,
} from "@acme/billing";
import { billingCatalogFor } from "@acme/config";
import type { Database, TenantTransaction } from "@acme/db";
import { createEmail, type EmailOptions, type NoticeSettings } from "@acme/email";
import type { TenantId } from "@acme/ids";
import type { createLogger } from "@acme/logger";
import type { PublicSettingsStore } from "./public-settings-store.ts";

export type BillingEmailConfig = Pick<EmailOptions, "brevo" | "delivery">;

export type BillingNotices = {
  graceDays: () => Promise<number>;
  onAccessEnded: (tx: TenantTransaction, subscriptionId: string) => Promise<boolean>;
  onCreditsCharged: (tx: TenantTransaction, now: Date) => Promise<boolean>;
  queueReminders: (tenantId: TenantId, now: Date) => Promise<void>;
  queuePriceChangingEmail: (tx: TenantTransaction, payload: PriceChangingEmailPayload) => Promise<boolean>;
  deliverNotices: (tenantId: TenantId) => Promise<void>;
};

function formatUsdPrice(usdCents: number, taxIncluded: boolean): string {
  const amount = `$${(usdCents / 100).toFixed(2)}`;
  return taxIncluded ? `${amount} (tax included)` : `${amount} plus tax`;
}

async function readBilling(settingsStore: PublicSettingsStore) {
  const { settings } = await settingsStore.read();
  return billingCatalogFor(settings);
}

type BillingEmailClient = ReturnType<typeof createEmail>;
type BillingCatalog = ReturnType<typeof billingCatalogFor>;

function queueLowCredit(
  tx: TenantTransaction,
  billing: BillingCatalog,
  now: Date,
  queue: (innerTx: TenantTransaction, message: ReminderNotice) => Promise<boolean>,
) {
  return maybeQueueLowCreditNotice(tx, {
    enabled: billing.notices.lowCredits.enabled,
    thresholdPercent: billing.lowCreditPercent,
    graceDays: billing.graceDays,
    now,
    queue,
  });
}

function buildReminderSender(
  database: Pick<Database, "withTenant">,
  email: BillingEmailClient,
  settingsStore: PublicSettingsStore,
) {
  return async (tenantId: TenantId, now: Date) => {
    const billing = await readBilling(settingsStore);
    const queue = (innerTx: TenantTransaction, message: ReminderNotice) =>
      email.queue(innerTx, message, billing.notices);
    const queued = await database.withTenant(tenantId, async (tx) => {
      const lowQueued = await queueLowCredit(tx, billing, now, queue);
      const packQueued = await queuePackExpiryReminders(tx, {
        enabled: billing.notices.packExpiring.enabled,
        reminderDays: billing.packReminderDays,
        now,
        queue,
      });
      return lowQueued || packQueued > 0;
    });
    if (queued) await email.deliver(tenantId, { notices: billing.notices, address: readNoticeAddress });
  };
}

function buildPriceChangeQueuer(email: BillingEmailClient, settingsStore: PublicSettingsStore) {
  return async (tx: TenantTransaction, payload: PriceChangingEmailPayload) => {
    const notices: NoticeSettings = (await readBilling(settingsStore)).notices;
    return email.queue(
      tx,
      {
        key: payload.key,
        notice: "termsChanging",
        values: {
          renewalDate: payload.values.renewalDate,
          price: formatUsdPrice(payload.values.newUsdCents, payload.values.newTaxIncluded),
          monthlyCredits: payload.values.newMonthlyCredits,
        },
      },
      notices,
    );
  };
}

/** Composes `@acme/email` with billing's notice address reader and published notice templates. */
export function createBillingNotices(options: {
  database: Pick<Database, "withTenant">;
  settingsStore: PublicSettingsStore;
  logger: Pick<ReturnType<typeof createLogger>, "info" | "warn">;
  email: BillingEmailConfig;
  now?: () => Date;
}): BillingNotices {
  const email = createEmail({
    database: options.database,
    brevo: options.email.brevo,
    delivery: options.email.delivery,
    now: options.now ?? (() => new Date()),
    logger: options.logger,
  });
  return {
    async graceDays() {
      return (await readBilling(options.settingsStore)).graceDays;
    },
    async onAccessEnded(tx, subscriptionId) {
      const notices: NoticeSettings = (await readBilling(options.settingsStore)).notices;
      return email.queue(
        tx,
        { key: `access-ended:${subscriptionId}`, notice: "accessEnded", values: {} },
        notices,
      );
    },
    async onCreditsCharged(tx, now) {
      const billing = await readBilling(options.settingsStore);
      return queueLowCredit(tx, billing, now, (innerTx, message) =>
        email.queue(innerTx, message, billing.notices),
      );
    },
    queueReminders: buildReminderSender(options.database, email, options.settingsStore),
    queuePriceChangingEmail: buildPriceChangeQueuer(email, options.settingsStore),
    async deliverNotices(tenantId) {
      const notices: NoticeSettings = (await readBilling(options.settingsStore)).notices;
      await email.deliver(tenantId, { notices, address: readNoticeAddress });
    },
  };
}
