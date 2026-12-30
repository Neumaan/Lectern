import { readNoticeAddress } from "@acme/billing";
import { billingCatalogFor } from "@acme/config";
import type { Database, TenantTransaction } from "@acme/db";
import { createEmail, type EmailOptions, type NoticeSettings } from "@acme/email";
import type { TenantId } from "@acme/ids";
import type { createLogger } from "@acme/logger";
import type { PublicSettingsStore } from "./public-settings-store.ts";

export type BillingEmailConfig = Pick<EmailOptions, "brevo" | "delivery">;

export type BillingNotices = {
  onAccessEnded: (tx: TenantTransaction, subscriptionId: string, now: Date) => Promise<boolean>;
  deliverNotices: (tenantId: TenantId) => Promise<void>;
};

async function readNotices(settingsStore: PublicSettingsStore): Promise<NoticeSettings> {
  const { settings } = await settingsStore.read();
  return billingCatalogFor(settings).notices;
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
    async onAccessEnded(tx, subscriptionId) {
      const notices = await readNotices(options.settingsStore);
      return email.queue(
        tx,
        { key: `access-ended:${subscriptionId}`, notice: "accessEnded", values: {} },
        notices,
      );
    },
    async deliverNotices(tenantId) {
      const notices = await readNotices(options.settingsStore);
      await email.deliver(tenantId, { notices, address: readNoticeAddress });
    },
  };
}
