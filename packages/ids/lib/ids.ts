import { z } from "zod";

// Source: https://zod.dev/api#uuids
export const uuidv7Schema = z.uuidv7();
export const userIdSchema = z.uuidv7().brand<"UserId">();
export const tenantIdSchema = z.uuidv7().brand<"TenantId">();
export const orgIdSchema = z.uuidv7().brand<"OrgId">();
export const artifactIdSchema = z.uuidv7().brand<"ArtifactId">();

export type UserId = z.infer<typeof userIdSchema>;
export type TenantId = z.infer<typeof tenantIdSchema>;
export type OrgId = z.infer<typeof orgIdSchema>;
export type ArtifactId = z.infer<typeof artifactIdSchema>;
