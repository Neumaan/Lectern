import { readNoticeAddress } from "@acme/billing";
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
  deliverNotices: (tenantId: TenantId) => Promise<void>;
};

async function readBilling(settingsStore: PublicSettingsStore) {
  const { settings } = await settingsStore.read();
  return billingCatalogFor(settings);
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
    async deliverNotices(tenantId) {
      const notices: NoticeSettings = (await readBilling(options.settingsStore)).notices;
      await email.deliver(tenantId, { notices, address: readNoticeAddress });
    },
  };
}
