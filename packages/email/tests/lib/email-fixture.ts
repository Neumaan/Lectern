import { billingCatalogFor, defaultLimits, limitsFor } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv, provisionAccount, type Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { onTestFinished } from "vitest";
import { startBrevo } from "../../../../tests/fakes/brevo.ts";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createEmail, type EmailOptions, type NoticeMessage } from "../../index.ts";

const start = new Date("2027-01-10T09:00:00.000Z");

/** Two tenants on PGlite under the application role, the fake Brevo, a clock the test moves and the log. */
export async function setupEmail() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  onTestFinished(() => pool.end());
  const brevo = await startBrevo();
  onTestFinished(brevo.close);
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const provision = async (subject: string) =>
    (await provisionAccount(pool, { provider: "clerk", subject, settings: {}, now: start })).tenantId;
  const [tenantId, otherTenantId] = [await provision("user_owner"), await provision("user_other")];
  const clock = { now: start };
  const logs: string[] = [];
  const notices = structuredClone(billingCatalogFor().notices);
  const instance = (options: Partial<EmailOptions> = {}) =>
    createEmail({
      database,
      brevo: brevo.options,
      delivery: limitsFor("emailDelivery", defaultLimits),
      now: () => clock.now,
      logger: createLogger({ write: (line) => logs.push(line) }),
      ...options,
    });
  const email = instance();
  const recipients: { address: string | undefined } = { address: "owner@example.test" };
  return {
    ...{ brevo, clock, database, email, instance, logs, notices, recipients, tenantId, otherTenantId },
    advance: (ms: number) => (clock.now = new Date(clock.now.getTime() + ms)),
    queue: (message: NoticeMessage, tenant = tenantId) =>
      database.withTenant(tenant, (tx) => email.queue(tx, message, notices)),
    deliver: (tenant = tenantId, from = email) =>
      from.deliver(tenant, { notices, address: () => Promise.resolve(recipients.address) }),
    stored: (tenant = tenantId) => storedMessages(database, tenant),
  };
}

export const accessEnded = (key = "ended:1"): NoticeMessage => ({ key, notice: "accessEnded", values: {} });

function storedMessages(database: Database, tenantId: TenantId) {
  return database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT message_key, status, attempts FROM app.email_messages ORDER BY message_key"),
  );
}
