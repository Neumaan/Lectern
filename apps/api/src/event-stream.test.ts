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
