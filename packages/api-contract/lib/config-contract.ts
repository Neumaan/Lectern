import { productSettingsSchema, publishedSettingsEnvelopeSchema } from "@acme/config";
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

const idempotencyKeySchema = z.string().trim().min(1).max(128);
const reasonSchema = z.string().trim().min(1).max(500);

export const configPublishRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    idempotencyKey: idempotencyKeySchema,
    settings: productSettingsSchema,
    reason: reasonSchema.optional(),
  })
  .strict();

export const configRollbackRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    sourceVersion: z.number().int().min(1),
    idempotencyKey: idempotencyKeySchema,
    reason: reasonSchema,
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
  })
  .strict();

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
    activeVersion: z.number().int().min(0),
    versions: z.array(configVersionRecordSchema),
    audit: z.array(configAuditRecordSchema),
  })
  .strict();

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

export const operatorConfigContract = {
  config: {
    history: oc
      .route({ method: "GET", path: "/internal/config/history", summary: "List settings history and audit" })
      .errors(serviceContractErrors)
      .output(configHistoryResponseSchema),
    review: oc
      .route({ method: "POST", path: "/internal/config/review", summary: "Review candidate settings diff" })
      .errors(serviceContractErrors)
      .input(configReviewRequestSchema)
      .output(configReviewResponseSchema),
    publish: oc
      .route({
        method: "POST",
        path: "/internal/config/publish",
        summary: "Publish runtime settings version",
        description: "Returns HTTP 200 when delivered or HTTP 202 when public copy delivery is pending.",
      })
      .errors(serviceContractErrors)
      .input(configPublishRequestSchema)
      .output(configCommandOutcomeSchema),
    rollback: oc
      .route({
        method: "POST",
        path: "/internal/config/rollback",
        summary: "Roll back runtime settings",
        description: "Returns HTTP 200 when delivered or HTTP 202 when public copy delivery is pending.",
      })
      .errors(serviceContractErrors)
      .input(configRollbackRequestSchema)
      .output(configCommandOutcomeSchema),
    repairDelivery: oc
      .route({
        method: "POST",
        path: "/internal/config/repair-delivery",
        summary: "Repair pending public settings delivery",
        description: "Returns HTTP 200 when delivered or HTTP 202 when public copy delivery is pending.",
      })
      .errors(serviceContractErrors)
      .input(configRepairDeliveryRequestSchema)
      .output(configRepairOutcomeSchema),
  },
};
