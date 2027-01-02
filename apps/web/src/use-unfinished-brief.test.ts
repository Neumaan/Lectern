// @vitest-environment jsdom
import type { PrivateAccountClient } from "@acme/api-contract";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useUnfinishedBrief, type RecoveredBrief } from "./use-unfinished-brief.ts";

type BriefClient = PrivateAccountClient["account"]["brief"];
type SaveResult = Awaited<ReturnType<BriefClient["save"]>>;

const defaultPolicy = {
  briefLifetimeMs: 604_800_000,
  briefMaxLength: 20_000,
  briefSaveIntervalMs: 3_000,
};

function makeRecovered(brief: RecoveredBrief["brief"]): RecoveredBrief {
  return {
    brief,
    guidanceDismissed: false,
    policy: defaultPolicy,
  };
}

function makeClient(saveImpl: BriefClient["save"]): BriefClient {
  return {
    get: () => Promise.resolve(makeRecovered(null)),
    save: saveImpl,
    guidance: (input) => Promise.resolve(input),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

const makeBrief = (text: string, version: number, expiresAt = "2026-06-22T12:00:03.000Z") => ({
  text,
  version,
  expiresAt,
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

test("initializes from recovered brief and keeps autosave timer running while typing", async () => {
  vi.useFakeTimers();
  const savedCalls: Array<{ text: string; expectedVersion: number | null }> = [];
  const client = makeClient((input) => {
    savedCalls.push(input);
    return Promise.resolve({ status: "saved", brief: makeBrief(input.text, 1) });
  });
  const { result } = renderHook(() => useUnfinishedBrief(makeRecovered(null), client));
  expect([result.current.text, result.current.dirty, result.current.saving]).toEqual(["", false, false]);
  act(() => result.current.edit("First"));
  expect(result.current.dirty).toBe(true);
  await advance(1_500);
  act(() => result.current.edit("First and second"));
  await advance(1_500);
  expect(savedCalls).toEqual([{ text: "First and second", expectedVersion: null }]);
  expect([result.current.dirty, result.current.saving]).toEqual([false, false]);
});

test("pauses autosave on conflict and supports keepMine decision", async () => {
  vi.useFakeTimers();
  const serverBrief = makeBrief("Edited elsewhere", 4, "2026-06-22T12:01:00.000Z");
  const savedCalls: Array<{ text: string; expectedVersion: number | null }> = [];
  const client = makeClient((input) => {
    savedCalls.push(input);
    if (savedCalls.length === 1) return Promise.resolve({ status: "conflict", brief: serverBrief });
    return Promise.resolve({ status: "saved", brief: { ...serverBrief, text: input.text, version: 5 } });
  });
  const { result } = renderHook(() =>
    useUnfinishedBrief(makeRecovered(makeBrief("Original", 3, "2026-06-22T12:00:00.000Z")), client),
  );
  act(() => result.current.edit("My draft"));
  await advance(3_000);
  expect(result.current.conflict).toEqual({ brief: serverBrief });
  await advance(6_000);
  expect(savedCalls).toHaveLength(1);
  await act(async () => {
    result.current.keepMine();
    await Promise.resolve();
  });
  expect(savedCalls[1]).toEqual({ text: "My draft", expectedVersion: 4 });
  expect([result.current.conflict, result.current.dirty]).toEqual([undefined, false]);
});

test("supports useSaved decision after conflict", async () => {
  vi.useFakeTimers();
  const serverBrief = makeBrief("Edited elsewhere", 4, "2026-06-22T12:01:00.000Z");
  const newerServer = { ...serverBrief, text: "Server wins", version: 6 };
  const conflictClient = makeClient(() => Promise.resolve({ status: "conflict", brief: newerServer }));
  const { result } = renderHook(() => useUnfinishedBrief(makeRecovered(serverBrief), conflictClient));
  act(() => result.current.edit("Local discard"));
  await advance(3_000);
  act(() => result.current.useSaved());
  expect([result.current.text, result.current.conflict, result.current.dirty]).toEqual([
    "Server wins",
    undefined,
    false,
  ]);
});

test("captures save errors, pauses autosave until retry, and clears error on success", async () => {
  vi.useFakeTimers();
  const failure = new Error("Network down");
  let attempts = 0;
  const client = makeClient((input) => {
    attempts += 1;
    if (attempts === 1) return Promise.reject(failure);
    return Promise.resolve({ status: "saved", brief: makeBrief(input.text, 1, "2026-06-22T12:00:05.000Z") });
  });
  const { result } = renderHook(() => useUnfinishedBrief(makeRecovered(null), client));
  act(() => result.current.edit("Resilient draft"));
  await advance(3_000);
  expect(result.current.error).toBe(failure);
  await advance(6_000);
  expect(attempts).toBe(1);
  await act(async () => {
    result.current.retry();
    await Promise.resolve();
  });
  expect([attempts, result.current.error, result.current.dirty]).toEqual([2, undefined, false]);
});

test("ignores late save completion after unmount", async () => {
  vi.useFakeTimers();
  let resolveSave: ((value: SaveResult) => void) | undefined;
  const client = makeClient(
    () =>
      new Promise<SaveResult>((resolve) => {
        resolveSave = resolve;
      }),
  );
  const { result, unmount } = renderHook(() => useUnfinishedBrief(makeRecovered(null), client));
  act(() => result.current.edit("In flight"));
  await advance(3_000);
  unmount();
  await act(async () => {
    resolveSave?.({ status: "saved", brief: makeBrief("In flight", 1) });
    await Promise.resolve();
  });
  expect(resolveSave).toBeTypeOf("function");
});
