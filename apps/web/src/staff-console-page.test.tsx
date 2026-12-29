// @vitest-environment jsdom
import { staffConsoleAccessPath } from "@acme/api-contract";
import { defaultProductSettings, defaultPublicContent, READINESS_PATH } from "@acme/config";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import type { ReverifySecondFactor } from "./staff-console-actions.tsx";
import {
  renderStaffConsole,
  setupStaffConsoleHarness,
  type ConsoleHandler,
} from "./tests/staff-console-render.tsx";
import {
  expectRateLimitedAlert,
  expectSessionExpiredAlert,
  jsonResponse,
  submitField,
} from "./tests/page-helpers.ts";
import { historyPath } from "./tests/staff-fixtures.ts";

const harness = setupStaffConsoleHarness();
const renderConsole = (
  handler: ConsoleHandler,
  options: { actions?: ReactNode; onReverify?: ReverifySecondFactor } = {},
) => renderStaffConsole(harness, handler, options);
const historyOnly =
  (handler: () => Response): ConsoleHandler =>
  (path) =>
    path === historyPath ? handler() : new Response("unavailable", { status: 503 });

const sampleHistory = {
  activeVersion: 2,
  versions: [
    {
      version: 2,
      schemaVersion: 1,
      settings: defaultProductSettings,
      actorId: "0199f0c0-0000-7000-8000-000000000010",
      sourceVersion: 1,
      reason: "Restore baseline copy",
      publishedAt: "2026-12-28T10:05:00.000Z",
    },
    {
      version: 1,
      schemaVersion: 1,
      settings: defaultProductSettings,
      actorId: "0199f0c0-0000-7000-8000-000000000010",
      sourceVersion: null,
      reason: "Initial publish",
      publishedAt: "2026-12-28T10:00:00.000Z",
    },
  ],
  audit: [
    {
      id: "0199f0c0-0000-7000-8000-000000000021",
      action: "rollback",
      actorId: "0199f0c0-0000-7000-8000-000000000010",
      previousVersion: 1,
      resultingVersion: 2,
      sourceVersion: 1,
      reason: "Restore baseline copy",
      createdAt: "2026-12-28T10:05:00.000Z",
    },
    {
      id: "0199f0c0-0000-7000-8000-000000000020",
      action: "publish",
      actorId: "0199f0c0-0000-7000-8000-000000000010",
      previousVersion: null,
      resultingVersion: 1,
      sourceVersion: null,
      reason: "Initial publish",
      createdAt: "2026-12-28T10:00:00.000Z",
    },
  ],
};

test("renders active version, history, audit log, and optional actions slot", async () => {
  await renderConsole(
    historyOnly(() => jsonResponse(sampleHistory)),
    { actions: <button type="button">Custom action</button> },
  );
  await waitFor(() => expect(screen.getByText("Active version").textContent).toBe("Active version"));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Staff console");
  expect(screen.getByRole("button", { name: "Custom action" }).textContent).toBe("Custom action");
  expect(screen.getAllByText("Restore baseline copy")).toHaveLength(2);
  expect([screen.getByText("Rollback").textContent, screen.getByText("Publish").textContent]).toEqual([
    "Rollback",
    "Publish",
  ]);
});

test("renders empty states when no version is published yet", async () => {
  await renderConsole(historyOnly(() => jsonResponse({ activeVersion: 0, versions: [], audit: [] })));
  await waitFor(() =>
    expect(screen.getByText("No published version yet").textContent).toBe("No published version yet"),
  );
  expect(screen.getByText("No configuration versions have been published.").textContent).toBe(
    "No configuration versions have been published.",
  );
  expect(screen.getByText("No configuration changes have been recorded.").textContent).toBe(
    "No configuration changes have been recorded.",
  );
});

test("admitted staff can check readiness without a configuration history grant", async () => {
  const { copy } = defaultPublicContent;
  const calls: string[] = [];
  await renderConsole((path) => {
    calls.push(path);
    if (path === historyPath) return new Response(null, { status: 404 });
    if (path === staffConsoleAccessPath) return new Response(null, { status: 204 });
    if (path === READINESS_PATH) return jsonResponse({ status: "ready" });
    return new Response(null, { status: 500 });
  });
  await waitFor(() => expect(calls).toEqual([historyPath, staffConsoleAccessPath]));
  expect(screen.queryByText(copy.staffConsoleVersionsHeading)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleCheckReadinessAction }));
  await screen.findByText(copy.staffConsoleReadinessReadyMessage);
  expect(calls).toEqual([historyPath, staffConsoleAccessPath, READINESS_PATH]);
});

test("asks for the second factor in place and loads the history once it is verified", async () => {
  let calls = 0;
  const codes: string[] = [];
  await renderConsole(
    historyOnly(() =>
      (calls += 1) === 1
        ? jsonResponse({ code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-mfa-1" }, 403)
        : jsonResponse({ activeVersion: 0, versions: [], audit: [] }),
    ),
    {
      onReverify: (code) => {
        codes.push(code);
        return Promise.resolve({ kind: "verified" });
      },
    },
  );
  await waitFor(() =>
    expect(screen.getByText("Second factor required").textContent).toBe("Second factor required"),
  );
  expect(screen.getByText("Reference: req-mfa-1").textContent).toBe("Reference: req-mfa-1");
  expect(screen.getByText(defaultPublicContent.copy.staffConsoleReverificationBody).tagName).toBe("P");
  expect(screen.queryByRole("button", { name: defaultPublicContent.copy.staffConsoleCancelAction })).toBeNull();
  await submitField(defaultPublicContent.signIn.authenticatorCodeLabel, "135790");
  await waitFor(() =>
    expect(screen.getByText("No published version yet").textContent).toBe("No published version yet"),
  );
  expect([calls, codes]).toEqual([2, ["135790"]]);
});

test("renders not-found on 404, SessionExpired on 401, RateLimitNotice on 429, and error reference on 500", async () => {
  await renderConsole(historyOnly(() => new Response(null, { status: 404 })));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  expect(screen.getByRole("link", { name: "Back to workspace" }).getAttribute("href")).toBe("/app");

  cleanup();
  harness.state.client?.queryClient.clear();
  await renderConsole(historyOnly(() => new Response(null, { status: 401 })));
  await waitFor(() => expectSessionExpiredAlert(screen.getByRole("alert")));

  cleanup();
  harness.state.client?.queryClient.clear();
  await renderConsole(
    historyOnly(() =>
      jsonResponse({ code: "RATE_LIMITED", message: "Slow down.", requestId: "req-429-1" }, 429, {
        "retry-after": "15",
      }),
    ),
  );
  await waitFor(() => expectRateLimitedAlert(screen.getByRole("alert")));
  expect(screen.getByText("Reference: req-429-1").textContent).toBe("Reference: req-429-1");

  cleanup();
  harness.state.client?.queryClient.clear();
  await renderConsole(
    historyOnly(() => jsonResponse({ code: "INTERNAL_ERROR", message: "Failed.", requestId: "req-err-9" }, 500)),
  );
  await waitFor(() => expect(screen.getByText("Reference: req-err-9").textContent).toBe("Reference: req-err-9"));
});
