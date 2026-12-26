import { z } from "zod";
import limitsDefaults from "../defaults/limits.json" with { type: "json" };

export const limitsBounds = {
  dbConnectTimeoutMs: { min: 1, max: 10_000 },
  dbIdleTimeoutMs: { min: 1, max: 60_000 },
  dbStatementTimeoutMs: { min: 1, max: 30_000 },
  dbMaxConnections: { min: 1, max: 20 },
  migrationLockKey: { min: 1, max: 2_147_483_647 },
  migrationLockTimeoutMs: { min: 1, max: 600_000 },
  migrationLockRetryMs: { min: 10, max: 10_000 },
  httpDeadlineMs: { min: 100, max: 60_000 },
  httpMaxAttempts: { min: 1, max: 10 },
  httpBaseBackoffMs: { min: 10, max: 5_000 },
  httpMaxBackoffMs: { min: 50, max: 30_000 },
  temporaryCopyTtlMs: { min: 60_000, max: 7 * 86_400_000 },
  maxSignedUrlLifetimeMs: { min: 60_000, max: 7 * 86_400_000 },
} as const;

const boundedLimit = (bounds: { min: number; max: number }) => z.number().int().min(bounds.min).max(bounds.max);

export const limitsSchema = z
  .object({
    dbConnectTimeoutMs: boundedLimit(limitsBounds.dbConnectTimeoutMs),
    dbIdleTimeoutMs: boundedLimit(limitsBounds.dbIdleTimeoutMs),
    dbStatementTimeoutMs: boundedLimit(limitsBounds.dbStatementTimeoutMs),
    dbMaxConnections: boundedLimit(limitsBounds.dbMaxConnections),
    migrationLockKey: boundedLimit(limitsBounds.migrationLockKey),
    migrationLockTimeoutMs: boundedLimit(limitsBounds.migrationLockTimeoutMs),
    migrationLockRetryMs: boundedLimit(limitsBounds.migrationLockRetryMs),
    httpDeadlineMs: boundedLimit(limitsBounds.httpDeadlineMs),
    httpMaxAttempts: boundedLimit(limitsBounds.httpMaxAttempts),
    httpBaseBackoffMs: boundedLimit(limitsBounds.httpBaseBackoffMs),
    httpMaxBackoffMs: boundedLimit(limitsBounds.httpMaxBackoffMs),
    temporaryCopyTtlMs: boundedLimit(limitsBounds.temporaryCopyTtlMs),
    maxSignedUrlLifetimeMs: boundedLimit(limitsBounds.maxSignedUrlLifetimeMs),
  })
  .strict()
  .refine(
    (value) => value.httpMaxBackoffMs >= value.httpBaseBackoffMs,
    "httpMaxBackoffMs must be greater than or equal to httpBaseBackoffMs.",
  );

export type LimitsConfig = z.infer<typeof limitsSchema>;

export const defaultLimits: LimitsConfig = limitsSchema.parse(limitsDefaults);
