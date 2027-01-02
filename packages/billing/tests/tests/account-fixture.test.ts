import { expect, test } from "vitest";
import { provisionedAccounts } from "../account-fixture.ts";

const addAccount = provisionedAccounts();
const now = new Date("2026-12-01T09:30:00.000Z");

test("every account has its own tenant, and queries run as the restricted application role", async () => {
  const [first, second] = [await addAccount(now), await addAccount(now)];
  expect([first.label, second.label]).toEqual(["account1", "account2"]);
  expect(first.tenantId).not.toBe(second.tenantId);
  const [role] = await first.database.withTenant(first.tenantId, (tx) =>
    tx.execute("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user"),
  );
  expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
});
