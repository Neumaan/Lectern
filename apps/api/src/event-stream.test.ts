import { limitsFor, parseLimitsEnv } from "@acme/config";
import { expect, test } from "vitest";
import { createEventStateSource } from "./event-stream.ts";

test("tracks contiguous updates, expires old cursors, and unsubscribes cleanly", () => {
  const source = createEventStateSource({ step: "idle" }, { maxHistory: 2 });
  const received: number[] = [];
  const unsubscribe = source.subscribe((update) => received.push(update.cursor));

  expect(source.readFrom(undefined)).toEqual({ kind: "reset", snapshot: { cursor: 0, state: { step: "idle" } } });
  source.publish({ step: "a" });
  source.publish({ step: "b" });
  unsubscribe();
  source.publish({ step: "c" });

  expect(received).toEqual([1, 2]);
  expect(source.readFrom(3)).toEqual({ kind: "events", events: [] });
  expect(source.readFrom(2)).toEqual({ kind: "events", events: [{ cursor: 3, state: { step: "c" } }] });
  expect(source.readFrom(0)).toEqual({ kind: "reset", snapshot: { cursor: 3, state: { step: "c" } } });
  expect(source.readFrom(99)).toEqual({ kind: "reset", snapshot: { cursor: 3, state: { step: "c" } } });
});

test.each([
  ["limits.json", {}, 10],
  ["EVENT_REPLAY_HISTORY", { EVENT_REPLAY_HISTORY: "3" }, 3],
] as const)("replays as many missed updates as %s keeps", (_label, env, kept) => {
  const source = createEventStateSource({ step: 0 }, limitsFor("eventStream", parseLimitsEnv(env)));
  for (let step = 1; step <= 12; step += 1) source.publish({ step });

  const oldestKept = 12 - kept + 1;
  const replayed = source.readFrom(oldestKept - 1);
  expect(replayed.kind === "events" ? replayed.events.map((event) => event.cursor) : []).toEqual(
    Array.from({ length: kept }, (_, index) => oldestKept + index),
  );
  expect(source.readFrom(oldestKept - 2)).toEqual({
    kind: "reset",
    snapshot: { cursor: 12, state: { step: 12 } },
  });
});
