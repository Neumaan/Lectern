import { expect, test } from "vitest";
import {
  isAllowedResetTarget,
  parseDatabaseEnv,
  postgresUrlSchema,
  StaleWriteFailure,
  UnknownCommitOutcomeFailure,
} from "../index.ts";

test("public @acme/db entry exports validated settings, reset guard, and typed errors", () => {
  const settings = parseDatabaseEnv({ APP_PROFILE: "local" });
  expect(postgresUrlSchema.safeParse(settings.appUrl).success).toBe(true);
  expect(isAllowedResetTarget(settings.migrationUrl, "local")).toBe(true);
  expect(new StaleWriteFailure({ code: "STALE_WRITE", expectedVersion: 2 })).toMatchObject({
    code: "STALE_WRITE",
    expectedVersion: 2,
  });
  expect(new UnknownCommitOutcomeFailure({ code: "UNKNOWN_COMMIT_OUTCOME" }).code).toBe("UNKNOWN_COMMIT_OUTCOME");
});
