import {
  CONFIG_HISTORY_PATH,
  CONFIG_PUBLISH_PATH,
  CONFIG_REPAIR_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_ROLLBACK_PATH,
  auditReasonSchema,
  configIdempotencyKeySchema,
  productSettingsSchema,
  publishedSettingsEnvelopeSchema,
} from "@acme/config";
import { oc } from "@orpc/contract";
import { z } from "zod";
import {
  FORBIDDEN_ACTION_MESSAGE,
  INTERNAL_ERROR_MESSAGE,
  RECORD_NOT_FOUND_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_UNAVAILABLE_MESSAGE,
  serviceErrorPayloadSchema,
} from "./errors.ts";

export const configPublishRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    idempotencyKey: configIdempotencyKeySchema,
    settings: productSettingsSchema,
    reason: auditReasonSchema.optional(),
  })
  .strict();

export const configRollbackRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    sourceVersion: z.number().int().min(1),
    idempotencyKey: configIdempotencyKeySchema,
    reason: auditReasonSchema,
  })
  .strict();

export const configReviewRequestSchema = z.object({ settings: productSettingsSchema }).strict();
export const configRepairDeliveryRequestSchema = z
  .object({ targetVersion: z.number().int().min(1).optional() })
  .strict();

export const configCommandOutcomeSchema = z
  .object({
    status: z.enum(["delivered", "pending_delivery"]),
    activeVersion: z.number().int().min(0),
    previousVersion: z.number().int().positive().nullable(),
    resultingVersion: z.number().int().positive(),
    sourceVersion: z.number().int().positive().nullable(),
    replayed: z.boolean(),
    skippedAsStale: z.boolean(),
    envelope: publishedSettingsEnvelopeSchema,
  })
  .strict();

export const configRepairOutcomeSchema = z
  .object({
    status: z.enum(["delivered", "pending_delivery"]),
    targetVersion: z.number().int().min(0),
    activeVersion: z.number().int().min(0).optional(),
    skippedAsStale: z.boolean(),
  })
  .strict();

export const configReviewResponseSchema = z
  .object({
    activeVersion: z.number().int().min(0),
    currentSettings: productSettingsSchema.nullable(),
    candidate: productSettingsSchema,
    changedFields: z.array(z.string().min(1)),
    /** Offers that publish but cannot be sold yet. Sent only to a page that accepts `CONFIG_BILLING_ACCEPT`. */
    notForSale: z
      .array(
        z.object({ label: z.string().min(1), intervalMonths: z.number().int().positive().optional() }).strict(),
      )
      .optional(),
  })
  .strict();

/** Why the billing catalog was refused. `offer` is the label of the plan or pack whose price differs. */
const catalogRefusalSchema = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("price_mismatch"), offer: z.string().min(1) }).strict(),
  z.object({ reason: z.literal("provider_unavailable") }).strict(),
]);

/** A settings error. `catalogRefusal` is sent only to a page that accepts `CONFIG_BILLING_ACCEPT`. */
export const configErrorPayloadSchema = serviceErrorPayloadSchema.extend({
  catalogRefusal: catalogRefusalSchema.optional(),
});

export const configVersionRecordSchema = z
  .object({
    version: z.number().int().positive(),
    schemaVersion: z.number().int().positive(),
    settings: productSettingsSchema,
    actorId: z.string().min(1),
    sourceVersion: z.number().int().positive().nullable(),
    reason: z.string().nullable(),
    publishedAt: z.iso.datetime(),
  })
  .strict();

export const configAuditRecordSchema = z
  .object({
    id: z.string().min(1),
    action: z.enum(["publish", "rollback"]),
    actorId: z.string().min(1),
    previousVersion: z.number().int().positive().nullable(),
    resultingVersion: z.number().int().positive(),
    sourceVersion: z.number().int().positive().nullable(),
    reason: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();

export const configHistoryResponseSchema = z
  .object({
    billingDefaults: productSettingsSchema.shape.billing,
    activeVersion: z.number().int().min(0),
    versions: z.array(configVersionRecordSchema),
    audit: z.array(configAuditRecordSchema),
  })
  .strict();

export type ConfigPublishRequest = z.infer<typeof configPublishRequestSchema>;
export type ConfigRollbackRequest = z.infer<typeof configRollbackRequestSchema>;
export type ConfigReviewRequest = z.infer<typeof configReviewRequestSchema>;
export type ConfigRepairDeliveryRequest = z.infer<typeof configRepairDeliveryRequestSchema>;
export type ConfigCommandOutcome = z.infer<typeof configCommandOutcomeSchema>;
export type ConfigRepairOutcome = z.infer<typeof configRepairOutcomeSchema>;
export type ConfigReviewResponse = z.infer<typeof configReviewResponseSchema>;
export type ConfigErrorPayload = z.infer<typeof configErrorPayloadSchema>;
export type ConfigHistory = z.infer<typeof configHistoryResponseSchema>;

export const serviceContractErrors = {
  BAD_REQUEST: { status: 400, message: VALIDATION_ERROR_MESSAGE, data: serviceErrorPayloadSchema },
  FORBIDDEN: {
    status: 403,
    message: FORBIDDEN_ACTION_MESSAGE,
    data: serviceErrorPayloadSchema,
  },
  NOT_FOUND: {
    status: 404,
    message: RECORD_NOT_FOUND_MESSAGE,
    data: serviceErrorPayloadSchema,
  },
  CONFLICT: {
    status: 409,
    message: "Settings changed or operation key conflicted.",
    data: serviceErrorPayloadSchema,
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: WORKSPACE_SETTINGS_UNAVAILABLE_MESSAGE,
    data: serviceErrorPayloadSchema,
  },
  INTERNAL_SERVER_ERROR: { status: 500, message: INTERNAL_ERROR_MESSAGE, data: serviceErrorPayloadSchema },
} as const;

const configChangeErrors = {
  ...serviceContractErrors,
  BAD_REQUEST: { ...serviceContractErrors.BAD_REQUEST, data: configErrorPayloadSchema },
  SERVICE_UNAVAILABLE: { ...serviceContractErrors.SERVICE_UNAVAILABLE, data: configErrorPayloadSchema },
} as const;

export const operatorConfigContract = {
  config: {
    history: oc
      .route({ method: "GET", path: CONFIG_HISTORY_PATH, summary: "List settings history and audit" })
      .errors(serviceContractErrors)
      .output(configHistoryResponseSchema),
    review: oc
      .route({ method: "POST", path: CONFIG_REVIEW_PATH, summary: "Review candidate settings diff" })
      .errors(serviceContractErrors)
      .input(configReviewRequestSchema)
      .output(configReviewResponseSchema),
    publish: oc
      .route({
        method: "POST",
        path: CONFIG_PUBLISH_PATH,
        summary: "Publish runtime settings version",
        description: "Returns HTTP 200 when delivered or HTTP 202 when public copy delivery is pending.",
      })
      .errors(configChangeErrors)
      .input(configPublishRequestSchema)
      .output(configCommandOutcomeSchema),
    rollback: oc
      .route({
        method: "POST",
        path: CONFIG_ROLLBACK_PATH,
        summary: "Roll back runtime settings",
        description: "Returns HTTP 200 when delivered or HTTP 202 when public copy delivery is pending.",
      })
      .errors(configChangeErrors)
      .input(configRollbackRequestSchema)
      .output(configCommandOutcomeSchema),
    repairDelivery: oc
      .route({
        method: "POST",
        path: CONFIG_REPAIR_PATH,
        summary: "Repair pending public settings delivery",
        description: "Returns HTTP 200 when delivered or HTTP 202 when public copy delivery is pending.",
      })
      .errors(serviceContractErrors)
      .input(configRepairDeliveryRequestSchema)
      .output(configRepairOutcomeSchema),
  },
};
