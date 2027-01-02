// @vitest-environment jsdom
import { defaultProductSettings, defaultPublicContent, formatCopy } from "@acme/config";
import { act, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { jsonResponse, routePath, setupPageHarness } from "./tests/page-helpers.ts";
import {
  commandOutcome,
  publishPath,
  readinessPath,
  repairPath,
  reviewPath,
  rollbackPath,
  twoVersionHistory,
} from "./tests/staff-fixtures.ts";

const harness = setupPageHarness(() => import("./staff-console-runner.ts"));
const { copy } = defaultPublicContent;
const publishPayload = {
  expectedVersion: 2,
  idempotencyKey: "runner-pub",
  settings: defaultProductSettings,
  reason: "Runner publish",
};

function serve(reply: (path: string, attempt: number) => Response | Promise<Response>) {
  const seen: Array<{ path: string; body: unknown }> = [];
  harness.respondWith(async (request) => {
    const path = routePath(request.url);
    seen.push({ path, body: request.method === "POST" ? await request.json() : undefined });
    return reply(path, seen.filter((entry) => entry.path === path).length);
  });
  return seen;
}

function renderRunner() {
  return renderHook(() => harness.state.page.useStaffActionRunner(copy)).result;
}

test("draft parsing and history defaults pick the active, first, or built-in settings", () => {
  const { parseDraftSettings, initialSettingsFrom, defaultRollbackTarget } = harness.state.page;
  const renamed = { ...defaultProductSettings, appName: "Runner Draft" };
  expect([parseDraftSettings("{not json"), parseDraftSettings('{"appName":1}')]).toEqual([undefined, undefined]);
  expect(parseDraftSettings(JSON.stringify(renamed))).toEqual(renamed);
  expect(initialSettingsFrom(twoVersionHistory(1))).toEqual(defaultProductSettings);
  expect(initialSettingsFrom(twoVersionHistory(9)).appName).toBe("Lectern Studio");
  const empty = { activeVersion: 0, versions: [], audit: [] };
  expect(initialSettingsFrom(empty)).toEqual(defaultProductSettings);
  const [onlyVersion] = twoVersionHistory(2).versions;
  const single = { activeVersion: 2, versions: onlyVersion === undefined ? [] : [onlyVersion], audit: [] };
  expect([defaultRollbackTarget(twoVersionHistory(2)), defaultRollbackTarget(twoVersionHistory(1))]).toEqual([
    "1",
    "2",
  ]);
  expect([defaultRollbackTarget(single), defaultRollbackTarget(empty)]).toEqual(["2", ""]);
});

test("publish reports a replayed pending delivery as a warning and calls onSuccess", async () => {
  const seen = serve(() =>
    jsonResponse(commandOutcome({ status: "pending_delivery", resultingVersion: 3, replayed: true })),
  );
  const runner = renderRunner();
  const onSuccess = vi.fn<() => void>();
  await act(() => harness.state.page.executePublish(runner.current, copy, publishPayload, onSuccess));
  expect(runner.current.feedback).toEqual({
    variant: "warning",
    title: formatCopy(copy.staffConsolePendingDeliveryMessage, { version: 3 }),
    body: copy.staffConsoleReplayedMessage,
  });
  expect([seen, onSuccess.mock.calls.length, runner.current.busy]).toEqual([
    [{ path: publishPath, body: publishPayload }],
    1,
    undefined,
  ]);
});

test("rollback refuses a blank reason, then sends the trimmed reason and names the requested source", async () => {
  const seen = serve(() => jsonResponse(commandOutcome({ resultingVersion: 5, sourceVersion: null })));
  const runner = renderRunner();
  const onSuccess = vi.fn<() => void>();
  const payload = { expectedVersion: 4, sourceVersion: 1, idempotencyKey: "runner-rb", reason: "   " };
  await act(() => harness.state.page.executeRollback(runner.current, copy, payload, onSuccess));
  expect(runner.current.feedback).toEqual({
    variant: "destructive",
    title: copy.staffConsoleRollbackReasonRequired,
  });
  expect(seen).toEqual([]);
  await act(() =>
    harness.state.page.executeRollback(runner.current, copy, { ...payload, reason: "  Undo banner " }, onSuccess),
  );
  expect(seen).toEqual([{ path: rollbackPath, body: { ...payload, reason: "Undo banner" } }]);
  expect(runner.current.feedback).toEqual({
    variant: "success",
    title: formatCopy(copy.staffConsoleRolledBackMessage, { sourceVersion: 1, version: 5 }),
  });
  expect(onSuccess).toHaveBeenCalledTimes(1);
});

test("repair pending delivery warns and readiness errors keep the request reference", async () => {
  serve((path) =>
    path === repairPath
      ? jsonResponse({ status: "pending_delivery", targetVersion: 4, skippedAsStale: false }, 202)
      : jsonResponse({ code: "INTERNAL_ERROR", message: "Down.", requestId: "req-ready-5" }, 500),
  );
  const runner = renderRunner();
  await act(() => harness.state.page.executeRepair(runner.current, copy));
  expect(runner.current.feedback).toEqual({
    variant: "warning",
    title: formatCopy(copy.staffConsoleRepairPendingMessage, { version: 4 }),
  });
  await act(() => harness.state.page.executeReadiness(runner.current, copy));
  expect(runner.current.feedback).toEqual({
    variant: "destructive",
    title: copy.staffConsoleActionErrorMessage,
    requestId: "req-ready-5",
  });
});

test.each([
  [
    { catalogRefusal: { reason: "price_mismatch", offer: "Starter" } },
    formatCopy(copy.staffConsolePriceError, { offer: "Starter" }),
  ],
  [{ catalogRefusal: { reason: "provider_unavailable" } }, copy.staffConsoleDodoUnavailable],
  [{ issues: [{ path: "billing", message: "Starter" }] }, copy.staffConsoleActionErrorMessage],
])("a publish refused with %o says why", async (detail, title) => {
  const payload = { code: "VALIDATION_ERROR", message: "Refused.", requestId: "req-price", ...detail };
  serve(() => jsonResponse(payload, 400));
  const runner = renderRunner();
  await act(() => harness.state.page.executePublish(runner.current, copy, publishPayload, () => undefined));
  expect(runner.current.feedback).toEqual({ variant: "destructive", title, requestId: "req-price" });
});

test("rate-limited actions expose a retry that reruns the same request", async () => {
  const seen = serve((_path, attempt) =>
    attempt === 1
      ? jsonResponse({ code: "RATE_LIMITED", message: "Slow.", requestId: "req-rl-6" }, 429)
      : jsonResponse(commandOutcome({ resultingVersion: 3 })),
  );
  const runner = renderRunner();
  await act(() => harness.state.page.executePublish(runner.current, copy, publishPayload, () => undefined));
  const limited = runner.current.feedback;
  if (limited?.variant !== "rate-limited") throw new Error(`Expected rate-limited, got ${limited?.variant}.`);
  expect(limited.requestId).toBe("req-rl-6");
  await act(() => limited.retry());
  expect(seen.map((entry) => entry.body)).toEqual([publishPayload, publishPayload]);
  expect(runner.current.feedback).toEqual({
    variant: "success",
    title: formatCopy(copy.staffConsolePublishedMessage, { version: 3 }),
  });
});

test("conflicts become conflict feedback and reverification replaces feedback with a pending retry", async () => {
  serve((path) =>
    path === reviewPath
      ? jsonResponse({ code: "CONFLICT", message: "Moved.", requestId: "req-cf-7" }, 409)
      : jsonResponse({ code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-rv-8" }, 403),
  );
  const runner = renderRunner();
  const onReview = vi.fn();
  await act(() => harness.state.page.executeReview(runner.current, defaultProductSettings, onReview));
  expect([runner.current.feedback, runner.current.reverification, onReview.mock.calls]).toEqual([
    { variant: "conflict", requestId: "req-cf-7" },
    undefined,
    [],
  ]);
  await act(() => harness.state.page.executePublish(runner.current, copy, publishPayload, () => undefined));
  expect([runner.current.feedback, runner.current.reverification?.requestId]).toEqual([undefined, "req-rv-8"]);
});

test("the runner is busy with the running action until its request settles", async () => {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const seen = serve(async () => {
    await gate;
    return jsonResponse({ status: "ready" });
  });
  const runner = renderRunner();
  let pending: Promise<void> = Promise.resolve();
  await act(() => {
    pending = harness.state.page.executeReadiness(runner.current, copy);
    return Promise.resolve();
  });
  expect([runner.current.busy, runner.current.feedback]).toEqual(["readiness", undefined]);
  await act(async () => {
    open();
    await pending;
  });
  expect([runner.current.busy, runner.current.feedback]).toEqual([
    undefined,
    { variant: "success", title: copy.staffConsoleReadinessReadyMessage },
  ]);
  expect(seen).toEqual([{ path: readinessPath, body: undefined }]);
});
