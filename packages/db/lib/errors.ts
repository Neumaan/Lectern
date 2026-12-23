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
