import { tenantIdSchema, type TenantId } from "@acme/ids";
import { z } from "zod";

export const objectClassSchema = z.enum([
  "private-original",
  "temporary-processing",
  "generated-media",
  "reusable-asset",
  "export",
  "published-snapshot",
]);

export type ObjectClass = z.infer<typeof objectClassSchema>;

const opaquePattern = "[A-Za-z0-9_-]{8,128}";
export const opaqueKeyPartSchema = z.string().regex(new RegExp(`^${opaquePattern}$`, "u"));

const uuidV7Pattern = "[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const classPattern = objectClassSchema.options.join("|");

export const objectKeySchema = z
  .string()
  .regex(new RegExp(`^${uuidV7Pattern}/(?:${classPattern})/${opaquePattern}$`, "u"))
  .brand<"ObjectKey">();

export type ObjectKey = z.infer<typeof objectKeySchema>;

export function allocateObjectKey(
  tenantId: TenantId,
  objectClass: ObjectClass,
  idGenerator: () => string,
): ObjectKey {
  const parsedTenant = tenantIdSchema.parse(tenantId);
  const parsedClass = objectClassSchema.parse(objectClass);
  const opaque = opaqueKeyPartSchema.parse(idGenerator());
  return objectKeySchema.parse(`${parsedTenant}/${parsedClass}/${opaque}`);
}

export function isDurableObjectClass(objectClass: ObjectClass): boolean {
  return objectClass !== "temporary-processing";
}
