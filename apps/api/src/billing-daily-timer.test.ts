import { expect, test } from "vitest";
import {
  msUntilNextUtcRun,
  parseDailyRunTimeUtc,
  startBillingDailyTimer,
  type TimerScheduler,
} from "./billing-daily-timer.ts";

type FakeHandle = { id: number; unrefCalled: boolean; unref: () => void };

function createFakeScheduler() {
  let nextId = 1;
  const scheduled = new Map<number, { delayMs: number; callback: () => void; handle: FakeHandle }>();
  const cleared: number[] = [];

  const scheduler: TimerScheduler<FakeHandle> = {
    setTimeout(callback, delayMs) {
      const id = nextId;
      nextId += 1;
      const handle: FakeHandle = {
        id,
        unrefCalled: false,
        unref() {
          handle.unrefCalled = true;
        },
      };
      scheduled.set(id, { delayMs, callback, handle });
      return handle;
    },
    clearTimeout(handle) {
      cleared.push(handle.id);
      scheduled.delete(handle.id);
    },
  };

  const flushNext = () => {
    const first = scheduled.entries().next();
    if (first.done) throw new Error("No scheduled timer to flush");
    const [id, entry] = first.value;
    scheduled.delete(id);
    entry.callback();
  };

  return { scheduler, scheduled, cleared, flushNext };
}

function createSilentLogger() {
  const warnings: string[] = [];
  return {
    warnings,
    logger: {
      info: () => undefined,
      warn: (_obj: unknown, msg?: string) => {
        if (msg !== undefined) warnings.push(msg);
      },
    },
  };
}

test("parseDailyRunTimeUtc parses valid HH:MM values and rejects invalid ones", () => {
  expect(parseDailyRunTimeUtc("03:00")).toEqual({ hour: 3, minute: 0 });
  expect(parseDailyRunTimeUtc("23:59")).toEqual({ hour: 23, minute: 59 });
  expect(() => parseDailyRunTimeUtc("24:00")).toThrow();
  expect(() => parseDailyRunTimeUtc("3:00")).toThrow();
});

test("msUntilNextUtcRun targets exact next UTC occurrence", () => {
  expect(msUntilNextUtcRun(new Date("2027-02-01T01:00:00.000Z"), 3, 0)).toBe(2 * 3_600_000);
  expect(msUntilNextUtcRun(new Date("2027-02-01T03:00:00.000Z"), 3, 0)).toBe(24 * 3_600_000);
  expect(msUntilNextUtcRun(new Date("2027-02-01T05:30:00.000Z"), 3, 0)).toBe(21.5 * 3_600_000);
});

function createTrackingTimer(initialIso: string) {
  let current = new Date(initialIso);
  let catchUpChecks = 0;
  const passTimes: string[] = [];
  const fake = createFakeScheduler();
  const { logger } = createSilentLogger();
  const timer = startBillingDailyTimer({
    readRunTimeUtc: () => "03:00",
    shouldRunCatchUp: () => {
      catchUpChecks += 1;
      return Promise.resolve(true);
    },
    runPass: (at) => {
      passTimes.push(at.toISOString());
      return Promise.resolve();
    },
    logger,
    now: () => current,
    scheduler: fake.scheduler,
  });
  return {
    timer,
    fake,
    passTimes,
    getCatchUpChecks: () => catchUpChecks,
    setCurrent: (iso: string) => {
      current = new Date(iso);
    },
  };
}

test("runs catch-up on startup when missed, makes zero queries between runs, and schedules next UTC run", async () => {
  const harness = createTrackingTimer("2027-02-01T05:00:00.000Z");
  await harness.timer.ready;
  expect(harness.getCatchUpChecks()).toBe(1);
  expect(harness.passTimes).toEqual(["2027-02-01T05:00:00.000Z"]);
  expect(harness.fake.scheduled.size).toBe(1);
  const firstEntry = [...harness.fake.scheduled.values()][0];
  expect(firstEntry?.delayMs).toBe(22 * 3_600_000);
  expect(firstEntry?.handle.unrefCalled).toBe(true);

  await Promise.resolve();
  expect(harness.getCatchUpChecks()).toBe(1);
  expect(harness.passTimes).toHaveLength(1);

  harness.setCurrent("2027-02-02T03:00:00.000Z");
  harness.fake.flushNext();
  await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
  expect(harness.getCatchUpChecks()).toBe(1);
  expect(harness.passTimes).toEqual(["2027-02-01T05:00:00.000Z", "2027-02-02T03:00:00.000Z"]);
  expect(harness.fake.scheduled.size).toBe(1);
  expect([...harness.fake.scheduled.values()][0]?.delayMs).toBe(24 * 3_600_000);

  harness.timer.stop();
  expect(harness.fake.scheduled.size).toBe(0);
  expect(harness.fake.cleared).toEqual([2]);
});

test("skips catch-up when not needed and clears pending timer cleanly on stop", async () => {
  const current = new Date("2027-02-01T01:00:00.000Z");
  let passCalls = 0;
  const fake = createFakeScheduler();
  const { logger } = createSilentLogger();

  const timer = startBillingDailyTimer({
    readRunTimeUtc: () => "03:00",
    shouldRunCatchUp: () => Promise.resolve(false),
    runPass: () => {
      passCalls += 1;
      return Promise.resolve();
    },
    logger,
    now: () => current,
    scheduler: fake.scheduler,
  });

  await timer.ready;
  expect(passCalls).toBe(0);
  expect(fake.scheduled.size).toBe(1);
  expect([...fake.scheduled.values()][0]?.delayMs).toBe(2 * 3_600_000);

  timer.stop();
  expect(fake.scheduled.size).toBe(0);
  expect(fake.cleared).toEqual([1]);
});
