import { configCommandOutcomeSchema, configHistoryResponseSchema } from "@acme/api-contract";
import { CONFIG_HISTORY_PATH, CONFIG_INTERNAL_PREFIX, defaultProductSettings, READINESS_PATH } from "@acme/config";
import { expect, test } from "vitest";
import {
  commandOutcome,
  historyPath,
  makeKeySequence,
  publishPath,
  readinessPath,
  repairPath,
  reviewPath,
  rollbackPath,
  twoVersionHistory,
} from "./staff-fixtures.ts";

test("fixture paths match the contract routes the staff client calls", () => {
  expect([historyPath, readinessPath]).toEqual([CONFIG_HISTORY_PATH, READINESS_PATH]);
  expect([reviewPath, publishPath, rollbackPath, repairPath]).toEqual(
    ["review", "publish", "rollback", "repair-delivery"].map((name) => `${CONFIG_INTERNAL_PREFIX}/${name}`),
  );
});

test("key sequences hand out keys in order and then numbered fallbacks", () => {
  const next = makeKeySequence("first", "second");
  expect([next(), next(), next(), next()]).toEqual(["first", "second", "key-fallback-2", "key-fallback-3"]);
  const independent = makeKeySequence();
  expect(independent()).toBe("key-fallback-0");
});

test("two-version history is a valid contract response for the requested active version", () => {
  const history = configHistoryResponseSchema.parse(twoVersionHistory(1));
  expect(history.activeVersion).toBe(1);
  expect(history.versions.map((entry) => [entry.version, entry.settings.appName, entry.reason])).toEqual([
    [2, "Lectern Studio", "Rename product"],
    [1, defaultProductSettings.appName, "Initial publish"],
  ]);
  expect(history.audit).toEqual([]);
  expect(twoVersionHistory().activeVersion).toBe(2);
});

test("command outcomes default to a delivered, non-replayed publish of the resulting version", () => {
  const outcome = configCommandOutcomeSchema.parse(commandOutcome({ resultingVersion: 4 }));
  expect(outcome).toMatchObject({
    status: "delivered",
    activeVersion: 4,
    previousVersion: 2,
    resultingVersion: 4,
    sourceVersion: null,
    replayed: false,
    skippedAsStale: false,
  });
  expect([outcome.envelope.settingsVersion, outcome.envelope.settings.appName]).toEqual([4, "Lectern Next"]);
});

test("command outcome overrides replace each default", () => {
  const outcome = configCommandOutcomeSchema.parse(
    commandOutcome({
      status: "pending_delivery",
      activeVersion: 2,
      previousVersion: null,
      resultingVersion: 3,
      sourceVersion: 1,
      replayed: true,
    }),
  );
  expect([outcome.status, outcome.activeVersion, outcome.previousVersion]).toEqual(["pending_delivery", 2, null]);
  expect([outcome.resultingVersion, outcome.sourceVersion, outcome.replayed]).toEqual([3, 1, true]);
});
