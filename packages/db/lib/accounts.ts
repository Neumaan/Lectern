import { productSettingsSchema, type ProductSettings } from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import { tenantIdSchema, userIdSchema, type TenantId, type UserId } from "@acme/ids";
import { z } from "zod";
import type { DatabasePool } from "./database.ts";

/** A verified identity at a provider that has an adapter. The subject never leaves the directory. */
export type ProviderIdentity = { readonly provider: "clerk"; readonly subject: string };

export type Account = { readonly userId: UserId; readonly tenantId: TenantId };

export type ProvisionAccountInput = ProviderIdentity & {
  /** The published settings. Their terms and privacy version is recorded when they define one. */
  readonly settings: Pick<ProductSettings, "termsVersion">;
  /** The time of provisioning, from the caller's clock. */
  readonly now: Date;
};

const identitySchema = z.object({ provider: z.enum(["clerk"]), subject: z.string().min(1).max(255) });
const provisionSchema = identitySchema.extend({
  settings: z.object({ termsVersion: productSettingsSchema.shape.termsVersion }),
  now: z.date(),
});
const accountRowSchema = z
  .object({ user_id: userIdSchema, tenant_id: tenantIdSchema })
  .transform((row): Account => ({ userId: row.user_id, tenantId: row.tenant_id }));

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["account"] });
  return parsed.data;
}

async function callDirectory(pool: DatabasePool, sql: string, values: readonly unknown[]): Promise<unknown> {
  const client = await pool.connect();
  try {
    return (await client.query(sql, values)).rows[0];
  } finally {
    client.release();
  }
}

/** The internal user and personal tenant mapped to a provider identity, or nothing when none exists. */
export async function resolveAccount(pool: DatabasePool, identity: ProviderIdentity) {
  const { provider, subject } = parseInput(identitySchema, identity);
  const row = await callDirectory(pool, "SELECT user_id, tenant_id FROM app.resolve_account($1, $2)", [
    provider,
    subject,
  ]);
  return row === undefined ? undefined : accountRowSchema.parse(row);
}

/**
 * Returns the account of a provider identity, creating its user, owned tenant and link when absent.
 * Repeated and concurrent calls for one identity return the same pair.
 */
export async function provisionAccount(pool: DatabasePool, input: ProvisionAccountInput): Promise<Account> {
  const { provider, subject, settings, now } = parseInput(provisionSchema, input);
  const sql = "SELECT user_id, tenant_id FROM app.provision_account($1, $2, $3, $4)";
  return accountRowSchema.parse(
    await callDirectory(pool, sql, [provider, subject, settings.termsVersion ?? null, now]),
  );
}
