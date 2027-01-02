import { z } from "zod";

const utcTimePattern = /^([01]\d|2[0-3]):([0-5]\d)$/u;
const dayMs = 86_400_000;

const dailyRunTimeSchema = z.string().regex(utcTimePattern);

export type TimerScheduler<THandle extends { unref?: () => void } = ReturnType<typeof setTimeout>> = {
  setTimeout(callback: () => void, delayMs: number): THandle;
  clearTimeout(handle: THandle): void;
};

type BillingDailyTimerLogger = {
  info: (obj: Record<string, unknown>, msg?: string) => void;
  warn: (obj: Record<string, unknown>, msg?: string) => void;
};

export type BillingDailyTimerOptions<THandle extends { unref?: () => void } = ReturnType<typeof setTimeout>> = {
  /** Reads the configured UTC run time (`HH:MM`). */
  readRunTimeUtc: () => Promise<string> | string;
  /** Checks on startup whether a missed day requires an immediate catch-up run. */
  shouldRunCatchUp: (now: Date, hour: number, minute: number) => Promise<boolean>;
  /** Executes one daily billing pass. */
  runPass: (now: Date) => Promise<unknown>;
  logger: BillingDailyTimerLogger;
  now?: () => Date;
  scheduler?: TimerScheduler<THandle>;
};

export type BillingDailyTimer = {
  /** Resolves once the startup catch-up check (and any catch-up run) has scheduled the next timer. */
  readonly ready: Promise<void>;
  /** Stops the timer and cancels any scheduled timeout cleanly. */
  stop(): void;
};

/** Parses a `HH:MM` UTC run time string into integer hour and minute values. */
export function parseDailyRunTimeUtc(value: string): { hour: number; minute: number } {
  const parsed = dailyRunTimeSchema.parse(value);
  const [hourText, minuteText] = parsed.split(":");
  return { hour: Number(hourText), minute: Number(minuteText) };
}

/** Returns exact milliseconds until the next occurrence of `hour:minute` UTC strictly after `now`. */
export function msUntilNextUtcRun(now: Date, hour: number, minute: number): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute, 0, 0);
  const target = next > now.getTime() ? next : next + dayMs;
  return target - now.getTime();
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UNKNOWN_ERROR";
}

type DailyTimerState<THandle extends { unref?: () => void }> = {
  options: BillingDailyTimerOptions<THandle>;
  now: () => Date;
  stopped: boolean;
  cancelActive: (() => void) | undefined;
};

function clearActiveTimer<THandle extends { unref?: () => void }>(state: DailyTimerState<THandle>) {
  if (state.cancelActive === undefined) return;
  const cancel = state.cancelActive;
  state.cancelActive = undefined;
  cancel();
}

function scheduleTimerTimeout<THandle extends { unref?: () => void }>(
  callback: () => void,
  delayMs: number,
  customScheduler?: TimerScheduler<THandle>,
): () => void {
  if (customScheduler !== undefined) {
    const handle = customScheduler.setTimeout(callback, delayMs);
    handle.unref?.();
    return () => customScheduler.clearTimeout(handle);
  }
  const handle = globalThis.setTimeout(callback, delayMs);
  handle.unref();
  return () => globalThis.clearTimeout(handle);
}

async function runDailyPassSafely<THandle extends { unref?: () => void }>(
  state: DailyTimerState<THandle>,
  label: string,
) {
  try {
    await state.options.runPass(state.now());
  } catch (error) {
    state.options.logger.warn({ errCode: errorName(error) }, label);
  }
}

async function executeScheduledRun<THandle extends { unref?: () => void }>(
  state: DailyTimerState<THandle>,
  hour: number,
  minute: number,
) {
  if (state.stopped) return;
  await runDailyPassSafely(state, "Scheduled daily billing run failed");
  if (state.stopped) return;
  try {
    const nextTime = parseDailyRunTimeUtc(await state.options.readRunTimeUtc());
    scheduleNextDailyRun(state, nextTime.hour, nextTime.minute);
  } catch (error) {
    state.options.logger.warn({ errCode: errorName(error) }, "Failed to read daily billing run time");
    scheduleNextDailyRun(state, hour, minute);
  }
}

function scheduleNextDailyRun<THandle extends { unref?: () => void }>(
  state: DailyTimerState<THandle>,
  hour: number,
  minute: number,
) {
  if (state.stopped) return;
  clearActiveTimer(state);
  const delayMs = msUntilNextUtcRun(state.now(), hour, minute);
  state.cancelActive = scheduleTimerTimeout(
    () => {
      state.cancelActive = undefined;
      void executeScheduledRun(state, hour, minute);
    },
    delayMs,
    state.options.scheduler,
  );
}

async function runInitialCatchUp<THandle extends { unref?: () => void }>(state: DailyTimerState<THandle>) {
  try {
    const { hour, minute } = parseDailyRunTimeUtc(await state.options.readRunTimeUtc());
    if (state.stopped) return;
    const catchUp = await state.options.shouldRunCatchUp(state.now(), hour, minute);
    if (state.stopped) return;
    if (catchUp) {
      await runDailyPassSafely(state, "Catch-up daily billing run failed");
      if (state.stopped) return;
    }
    scheduleNextDailyRun(state, hour, minute);
  } catch (error) {
    state.options.logger.warn({ errCode: errorName(error) }, "Daily billing timer startup failed");
    scheduleNextDailyRun(state, 3, 0);
  }
}

/**
 * Schedules the daily billing run using a single `setTimeout` targeting the configured UTC time.
 * Never polls the database between scheduled runs. On start, runs catch-up once if a day was missed.
 */
export function startBillingDailyTimer<THandle extends { unref?: () => void } = ReturnType<typeof setTimeout>>(
  options: BillingDailyTimerOptions<THandle>,
): BillingDailyTimer {
  const state: DailyTimerState<THandle> = {
    options,
    now: options.now ?? (() => new Date()),
    stopped: false,
    cancelActive: undefined,
  };
  return {
    ready: runInitialCatchUp(state),
    stop() {
      state.stopped = true;
      clearActiveTimer(state);
    },
  };
}
