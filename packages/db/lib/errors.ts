import { TaggedError } from "@acme/errors";

export class StaleWriteFailure extends TaggedError("StaleWriteFailure")<{
  readonly code: "STALE_WRITE";
  readonly expectedVersion: number;
}> {}

export class ConfigConflictFailure extends TaggedError("ConfigConflictFailure")<{
  readonly code: "CONFLICT";
  readonly reason: "IDEMPOTENCY_KEY_REUSED";
}> {}

export class UnknownCommitOutcomeFailure extends TaggedError("UnknownCommitOutcomeFailure")<{
  readonly code: "UNKNOWN_COMMIT_OUTCOME";
}> {}

export class WebhookConflictFailure extends TaggedError("WebhookConflictFailure")<{
  readonly code: "CONFLICT";
  readonly reason: "WEBHOOK_PAYLOAD_MISMATCH";
}> {}

/** A migration failed and rolled back. Earlier migrations of the run stay applied and recorded. */
export class MigrationFailure extends TaggedError("MigrationFailure")<{
  readonly code: "MIGRATION_FAILED";
  readonly migration: string;
  readonly applied: readonly string[];
  readonly sqlState: string | undefined;
}> {}

/** Another runner held the migration lock past the configured wait. Nothing was applied. */
export class MigrationLockTimeoutFailure extends TaggedError("MigrationLockTimeoutFailure")<{
  readonly code: "MIGRATION_LOCK_TIMEOUT";
  readonly timeoutMs: number;
}> {}

/** The migration session broke, so the run stopped instead of continuing on a session without the lock. */
export class MigrationSessionFailure extends TaggedError("MigrationSessionFailure")<{
  readonly code: "MIGRATION_SESSION_LOST";
  readonly reason: "CONNECTION_LOST" | "ROLLBACK_FAILED";
}> {}
