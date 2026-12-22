import { TaggedError } from "@acme/errors";

export class StaleWriteFailure extends TaggedError("StaleWriteFailure")<{
  readonly code: "STALE_WRITE";
  readonly expectedVersion: number;
}> {}

export class UnknownCommitOutcomeFailure extends TaggedError("UnknownCommitOutcomeFailure")<{
  readonly code: "UNKNOWN_COMMIT_OUTCOME";
}> {}
