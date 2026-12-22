import { expect, test } from "vitest";
import { StaleWriteFailure, UnknownCommitOutcomeFailure } from "../../index.ts";

test("tags stale write and unknown commit outcome errors with expected metadata", () => {
  const stale = new StaleWriteFailure({ code: "STALE_WRITE", expectedVersion: 4 });
  expect(stale._tag).toBe("StaleWriteFailure");
  expect(stale.code).toBe("STALE_WRITE");
  expect(stale.expectedVersion).toBe(4);

  const unknown = new UnknownCommitOutcomeFailure({ code: "UNKNOWN_COMMIT_OUTCOME" });
  expect(unknown._tag).toBe("UnknownCommitOutcomeFailure");
  expect(unknown.code).toBe("UNKNOWN_COMMIT_OUTCOME");
});
