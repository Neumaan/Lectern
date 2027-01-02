// @vitest-environment jsdom
import { configPublishRequestSchema, staffConsoleAccessPath } from "@acme/api-contract";
import { defaultProductSettings, defaultPublicContent } from "@acme/config";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { z } from "zod";
import type { ReverifySecondFactor } from "./staff-console-actions.tsx";
import {
  renderStaffConsole,
  setupStaffConsoleHarness,
  type ConsoleHandler,
} from "./tests/staff-console-render.tsx";
import { expectRateLimitedAlert, expectSessionExpiredAlert, jsonResponse } from "./tests/page-helpers.ts";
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
} from "./tests/staff-fixtures.ts";

const harness = setupStaffConsoleHarness();
const configPublishBody = z.object({ settings: z.unknown() });
const renderConsole = (
  handler: ConsoleHandler,
  options: { onReverify?: ReverifySecondFactor; createIdempotencyKey?: () => string } = {},
) => renderStaffConsole(harness, handler, options);
const inputById = (id: string): HTMLInputElement => {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement)) throw new Error(`Missing input #${id}.`);
  return el;
};
const notFound = () => new Response(null, { status: 404 });
const buttonByName = (name: string) => screen.getByRole("button", { name });
const draftJson = (appName: string) => JSON.stringify({ ...defaultProductSettings, appName }, null, 2);
const reviewPayload = (activeVersion: number, current = defaultProductSettings.appName, candidate = current) =>
  jsonResponse({
    activeVersion,
    currentSettings: { ...defaultProductSettings, appName: current },
    candidate: { ...defaultProductSettings, appName: candidate },
    changedFields: ["appName"],
  });
const reviewAndPublish = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Review changes" }));
  await waitFor(() => expect(buttonByName("Publish version").hasAttribute("disabled")).toBe(false));
  fireEvent.click(buttonByName("Publish version"));
};

test("reviews changed fields, publishes with reason and idempotency key, and reloads history", async () => {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  let historyCalls = 0;
  await renderConsole(
    (path, method, body) => {
      requests.push({ path, method, body });
      if (path === historyPath) return jsonResponse(twoVersionHistory((historyCalls += 1) === 1 ? 2 : 3));
      if (path === reviewPath) return reviewPayload(2, "Lectern Studio", "Lectern Next");
      return path === publishPath ? jsonResponse(commandOutcome({ resultingVersion: 3 })) : notFound();
    },
    { createIdempotencyKey: makeKeySequence("pub-key-1", "rb-key-1", "pub-key-2", "pub-key-3") },
  );
  await waitFor(() => expect(buttonByName("Review changes").textContent).toBe("Review changes"));
  fireEvent.change(screen.getByLabelText("Settings JSON"), { target: { value: draftJson("Lectern Next") } });
  fireEvent.change(inputById("staff-publish-reason"), { target: { value: "Launch updated name" } });
  fireEvent.click(buttonByName("Review changes"));
  await waitFor(() => expect(screen.getByText("appName").textContent).toBe("appName"));
  fireEvent.click(buttonByName("Publish version"));
  await waitFor(() => expect(screen.getByText("Published version v3.").textContent).toBe("Published version v3."));
  await waitFor(() => expect(historyCalls).toBe(2));
  expect(requests.find((item) => item.path === publishPath)?.body).toEqual({
    expectedVersion: 2,
    idempotencyKey: "pub-key-3",
    settings: { ...defaultProductSettings, appName: "Lectern Next" },
    reason: "Launch updated name",
  });
});

test("refuses publishing an unreviewed or edited draft until reviewed again", async () => {
  const publishCalls: unknown[] = [];
  await renderConsole((path, _method, body) => {
    if (path === historyPath) return jsonResponse(twoVersionHistory(2));
    if (path === reviewPath) return reviewPayload(2, "Lectern Studio", "Reviewed Draft");
    if (path !== publishPath) return notFound();
    publishCalls.push(body);
    return jsonResponse(commandOutcome({ resultingVersion: 3 }));
  });
  const draftField = await screen.findByLabelText("Settings JSON");
  const publish = () => buttonByName("Publish version");
  expect(publish().hasAttribute("disabled")).toBe(true);
  fireEvent.click(publish());
  fireEvent.change(draftField, { target: { value: draftJson("Reviewed Draft") } });
  expect(publish().hasAttribute("disabled")).toBe(true);
  fireEvent.click(publish());
  fireEvent.click(buttonByName("Review changes"));
  await waitFor(() => expect(publish().hasAttribute("disabled")).toBe(false));
  fireEvent.change(draftField, { target: { value: draftJson("Different Draft") } });
  expect(publish().hasAttribute("disabled")).toBe(true);
  fireEvent.click(publish());
  expect(publishCalls).toEqual([]);
  fireEvent.click(buttonByName("Review changes"));
  await waitFor(() => expect(publish().hasAttribute("disabled")).toBe(false));
});

test("publishes settings from a newer API without losing one it does not know, and refuses a mistyped one", async () => {
  const { copy } = defaultPublicContent;
  const newerSettings = { ...defaultProductSettings, uiLabels: { dockPanel: "Dock panel" } };
  const history = twoVersionHistory(2);
  const versions = history.versions.map((entry) => ({ ...entry, settings: newerSettings }));
  const published: unknown[] = [];
  await renderConsole((path, _method, body) => {
    if (path === historyPath) return jsonResponse({ ...history, versions });
    if (path === reviewPath) return reviewPayload(2, newerSettings.appName, "Lectern Next");
    if (path !== publishPath) return notFound();
    published.push(configPublishBody.parse(body).settings);
    return jsonResponse(commandOutcome({ resultingVersion: 3 }));
  });
  const draft = await screen.findByLabelText(copy.staffConsoleDraftLabel);
  const setDraft = (settings: object) => fireEvent.change(draft, { target: { value: JSON.stringify(settings) } });
  setDraft({ ...newerSettings, apName: "Typo" });
  fireEvent.click(buttonByName("Review changes"));
  expect((await screen.findByText(copy.staffConsoleInvalidDraftMessage)).textContent).toBe(
    copy.staffConsoleInvalidDraftMessage,
  );
  expect(published).toEqual([]);
  setDraft({ ...newerSettings, appName: "Lectern Next" });
  await reviewAndPublish();
  await screen.findByText("Published version v3.");
  expect(published).toEqual([{ ...newerSettings, appName: "Lectern Next" }]);
});

test("rolls back with required reason and idempotency key", async () => {
  const requests: Array<{ path: string; body: unknown }> = [];
  let historyCalls = 0;
  await renderConsole(
    (path, _method, body) => {
      requests.push({ path, body });
      if (path === historyPath) return jsonResponse(twoVersionHistory((historyCalls += 1) === 1 ? 2 : 3));
      return path === rollbackPath
        ? jsonResponse(commandOutcome({ resultingVersion: 3, sourceVersion: 1 }))
        : notFound();
    },
    { createIdempotencyKey: makeKeySequence("pub-key-1", "rb-key-1", "rb-key-2", "rb-key-3") },
  );
  await waitFor(() => expect(buttonByName("Roll back version").textContent).toBe("Roll back version"));
  fireEvent.click(buttonByName("Roll back version"));
  await waitFor(() =>
    expect(screen.getByText("Enter a reason before rolling back.").textContent).toBe(
      "Enter a reason before rolling back.",
    ),
  );
  fireEvent.change(screen.getByLabelText("Source version"), { target: { value: "1" } });
  fireEvent.change(inputById("staff-rollback-reason"), { target: { value: "Restore baseline" } });
  fireEvent.click(buttonByName("Roll back version"));
  await waitFor(() =>
    expect(screen.getByText("Rolled back to version v1 as v3.").textContent).toBe(
      "Rolled back to version v1 as v3.",
    ),
  );
  expect(requests.find((item) => item.path === rollbackPath)?.body).toEqual({
    expectedVersion: 2,
    sourceVersion: 1,
    idempotencyKey: "rb-key-3",
    reason: "Restore baseline",
  });
});

test("rolls back using explicit versions without a history grant", async () => {
  const { copy } = defaultPublicContent;
  const requests: unknown[] = [];
  await renderConsole(
    (path, _method, body) => {
      if (path === staffConsoleAccessPath) return new Response(null, { status: 204 });
      if (path !== rollbackPath) return notFound();
      requests.push(body);
      return jsonResponse(commandOutcome({ resultingVersion: 5, sourceVersion: 2 }));
    },
    { createIdempotencyKey: makeKeySequence("publish", "rollback", "expected", "source", "reason") },
  );
  const submit = await screen.findByRole("button", { name: copy.staffConsoleRollbackSubmitAction });
  expect(submit.hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByLabelText(copy.staffConsoleActiveVersionLabel), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText(copy.staffConsoleRollbackVersionLabel), { target: { value: "2" } });
  fireEvent.change(inputById("staff-rollback-reason"), { target: { value: "Restore retained version" } });
  fireEvent.click(submit);
  await screen.findByText("Rolled back to version v2 as v5.");
  expect(requests).toEqual([
    { expectedVersion: 4, sourceVersion: 2, idempotencyKey: "reason", reason: "Restore retained version" },
  ]);
});

test("repairs delivery, and after a 409 publishes only once the draft is reviewed against the new version", async () => {
  let historyCalls = 0;
  const expectedVersions: number[] = [];
  await renderConsole((path, _method, body) => {
    if (path === historyPath) return jsonResponse(twoVersionHistory((historyCalls += 1) === 1 ? 2 : 3));
    if (path === reviewPath) return reviewPayload(historyCalls === 1 ? 2 : 3);
    if (path === repairPath)
      return jsonResponse({ status: "delivered", targetVersion: 2, activeVersion: 2, skippedAsStale: false });
    if (path !== publishPath) return notFound();
    expectedVersions.push(configPublishRequestSchema.parse(body).expectedVersion);
    return jsonResponse({ code: "CONFLICT", message: "Version changed.", requestId: "req-conflict-7" }, 409);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Repair delivery" }));
  await screen.findByText("Public delivery is up to date at version v2.");
  await reviewAndPublish();
  await screen.findByText("Reference: req-conflict-7");
  fireEvent.click(buttonByName("Reload history"));
  await waitFor(() => expect(historyCalls).toBe(2));
  const publish = () => buttonByName("Publish version");
  await screen.findByText(defaultPublicContent.copy.staffConsoleReviewAgainMessage);
  expect(publish().hasAttribute("disabled")).toBe(true);
  fireEvent.click(buttonByName("Review changes"));
  await waitFor(() => expect(publish().hasAttribute("disabled")).toBe(false));
  expect(screen.queryByText(defaultPublicContent.copy.staffConsoleReviewAgainMessage)).toBeNull();
  fireEvent.click(publish());
  await waitFor(() => expect(expectedVersions).toEqual([2, 3]));
});

test("re-verifies second factor on REVERIFICATION_REQUIRED and keeps the idempotency key", async () => {
  const publishBodies: Array<{ idempotencyKey: string }> = [];
  const submittedCodes: string[] = [];
  let attempts = 0;
  const onReverify: ReverifySecondFactor = (code) => {
    submittedCodes.push(code);
    return Promise.resolve(code === "123456" ? { kind: "verified" } : { kind: "incorrect" });
  };
  await renderConsole(
    (path, _method, body) => {
      if (path === historyPath) return jsonResponse(twoVersionHistory(2));
      if (path === reviewPath) return reviewPayload(2);
      if (path !== publishPath) return notFound();
      publishBodies.push(configPublishRequestSchema.parse(body));
      return (attempts += 1) === 1
        ? jsonResponse({ code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-mfa-42" }, 403)
        : jsonResponse(commandOutcome({ resultingVersion: 3 }));
    },
    { onReverify, createIdempotencyKey: makeKeySequence("stable-pub-key", "stable-rb-key", "next-pub-key") },
  );
  await reviewAndPublish();
  await waitFor(() => expect(screen.getByText("Reference: req-mfa-42").textContent).toBe("Reference: req-mfa-42"));
  const codeInput = screen.getByLabelText("Authenticator code");
  fireEvent.change(codeInput, { target: { value: "000000" } });
  fireEvent.click(buttonByName("Verify code"));
  const incorrect = defaultPublicContent.signIn.authenticatorIncorrectBody;
  await waitFor(() => expect(screen.getByText(incorrect).textContent).toBe(incorrect));
  fireEvent.change(codeInput, { target: { value: "123456" } });
  fireEvent.click(buttonByName("Verify code"));
  await waitFor(() => expect(screen.getByText("Published version v3.").textContent).toBe("Published version v3."));
  expect([submittedCodes, publishBodies.map((b) => b.idempotencyKey)]).toEqual([
    ["000000", "123456"],
    ["stable-pub-key", "stable-pub-key"],
  ]);
});

const actionResponse = (status: number, body?: unknown) =>
  body === undefined ? new Response(null, { status }) : jsonResponse(body, status);

function makeActionErrorHandler(): ConsoleHandler {
  let [readinessCalls, reviewCalls] = [0, 0];
  const fixed = new Map([
    [historyPath, () => jsonResponse(twoVersionHistory(2))],
    [
      publishPath,
      () => actionResponse(429, { code: "RATE_LIMITED", message: "Slow down.", requestId: "req-act-429" }),
    ],
  ]);
  return (path) => {
    const hit = fixed.get(path);
    if (hit) return hit();
    if (path === reviewPath) return (reviewCalls += 1) === 1 ? reviewPayload(2) : actionResponse(401);
    if (path === readinessPath) {
      const ok = (readinessCalls += 1) === 1;
      return actionResponse(ok ? 200 : 503, { status: ok ? "ready" : "unavailable" });
    }
    return notFound();
  };
}

test("handles action 404, readiness ready/unavailable, 429 RateLimitNotice, and 401 SessionExpired", async () => {
  await renderConsole(makeActionErrorHandler());
  fireEvent.click(await screen.findByRole("button", { name: "Repair delivery" }));
  await waitFor(() =>
    expect(screen.getByText("You do not have permission for this action.").textContent).toBe(
      "You do not have permission for this action.",
    ),
  );
  expect(within(screen.getByRole("region", { name: "Version history" })).getByText("v2").textContent).toBe("v2");
  fireEvent.click(buttonByName("Check readiness"));
  await screen.findByText("Database readiness check passed.");
  fireEvent.click(buttonByName("Check readiness"));
  await screen.findByText("Database readiness check reported unavailable.");
  await reviewAndPublish();
  await waitFor(() => expectRateLimitedAlert(screen.getByRole("alert")));
  fireEvent.click(buttonByName("Review changes"));
  await waitFor(() => expectSessionExpiredAlert(screen.getByRole("alert")));
});
