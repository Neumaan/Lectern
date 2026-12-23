import { ValidationFailure } from "@acme/errors";
import { tenantIdSchema, uuidv7Schema, type TenantId } from "@acme/ids";
import { z } from "zod";
import { StaleWriteFailure } from "./errors.ts";
import type { TenantTransaction } from "./database.ts";

const updateSqlByTarget = new Map<string, string>([
  [
    "app.tenant_fixture.content",
    `UPDATE app.tenant_fixture
     SET content = $1, version = version + 1
     WHERE tenant_id = $2 AND id = $3 AND version = $4
     RETURNING id, version`,
  ],
]);

const versionedRowSchema = z.object({
  id: uuidv7Schema,
  version: z.coerce.number().int().positive(),
});

export type VersionedUpdateInput = {
  readonly table: "app.tenant_fixture";
  readonly tenantId: TenantId;
  readonly id: string;
  readonly expectedVersion: number;
  readonly column: "content";
  readonly value: string;
};

export type VersionedUpdateResult = {
  readonly id: string;
  readonly version: number;
};

export async function updateVersionedRow(
  tx: TenantTransaction,
  input: VersionedUpdateInput,
): Promise<VersionedUpdateResult> {
  const sql = updateSqlByTarget.get(`${input.table}.${input.column}`);
  if (sql === undefined) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["table", "column"] });
  }
  const parsedTenant = tenantIdSchema.safeParse(input.tenantId);
  if (!parsedTenant.success || parsedTenant.data !== (await tx.currentTenantId())) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["tenantId"] });
  }
  if (
    !uuidv7Schema.safeParse(input.id).success ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1
  ) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["id", "expectedVersion"] });
  }
  const rows = await tx.execute<Record<string, unknown>>(sql, [
    input.value,
    parsedTenant.data,
    input.id,
    input.expectedVersion,
  ]);
  const updated = rows[0];
  if (!updated) throw new StaleWriteFailure({ code: "STALE_WRITE", expectedVersion: input.expectedVersion });
  return versionedRowSchema.parse(updated);
}
