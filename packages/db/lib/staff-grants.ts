import { staffPermissions } from "@acme/authz";
import { auditReasonSchema } from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import { userIdSchema, type UserId } from "@acme/ids";
import { z } from "zod";
import type { TenantTransaction } from "./database.ts";

const permissionSchema = z.enum(staffPermissions);
const grantChangeSchema = z.strictObject({
  action: z.enum(["grant", "revoke"]),
  userId: userIdSchema,
  permission: permissionSchema,
  reason: auditReasonSchema,
  now: z.date(),
});
type StaffGrantChange = z.infer<typeof grantChangeSchema>;

export function parseStaffGrantChange(input: unknown): StaffGrantChange {
  const parsed = grantChangeSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ValidationFailure({
    code: "VALIDATION_ERROR",
    fields: parsed.error.issues.map((issue) => issue.path.join(".")),
  });
}

const grantStatements = {
  grant: `WITH changed AS (
    INSERT INTO app.staff_grants (tenant_id, user_id, permission)
    VALUES (app.current_tenant_id(), $1, $2)
    ON CONFLICT DO NOTHING
    RETURNING tenant_id, user_id, permission
  )
  INSERT INTO app.staff_grant_audit (tenant_id, user_id, permission, action, reason, changed_at)
    SELECT tenant_id, user_id, permission, 'grant', $3, $4 FROM changed RETURNING id`,
  revoke: `WITH changed AS (
    DELETE FROM app.staff_grants
      WHERE tenant_id = app.current_tenant_id() AND user_id = $1 AND permission = $2
    RETURNING tenant_id, user_id, permission
  )
  INSERT INTO app.staff_grant_audit (tenant_id, user_id, permission, action, reason, changed_at)
    SELECT tenant_id, user_id, permission, 'revoke', $3, $4 FROM changed RETURNING id`,
} satisfies Record<StaffGrantChange["action"], string>;

/** Appends an audit record in the same statement whenever the grant changes. */
export async function changeStaffGrant(tx: TenantTransaction, change: StaffGrantChange): Promise<boolean> {
  const { action, userId, permission, reason, now } = parseStaffGrantChange(change);
  const changed = await tx.execute(grantStatements[action], [userId, permission, reason, now]);
  return changed.length > 0;
}

export async function listStaffPermissions(tx: TenantTransaction, userId: UserId) {
  const grants = await tx.execute(
    "SELECT permission FROM app.staff_grants WHERE tenant_id = app.current_tenant_id() AND user_id = $1 ORDER BY permission",
    [userId],
  );
  return grants.map(({ permission }) => permissionSchema.parse(permission));
}
