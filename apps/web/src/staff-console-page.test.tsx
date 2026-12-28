// @vitest-environment jsdom
import { configPublishRequestSchema } from "@acme/api-contract";
import { defaultFeatures, defaultLocalization, defaultProductSettings, defaultPublicContent } from "@acme/config";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import type { ReverifySecondFactor } from "./staff-console-actions.tsx";

const fetchHarness = createFetchHarness();
const historyPath = "/internal/config/history";
const reviewPath = "/internal/config/review";
const publishPath = "/internal/config/publish";
const rollbackPath = "/internal/config/rollback";
const repairPath = "/internal/config/repair-delivery";
const readinessPath = "/readyz";

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function rpcResponse(payload: unknown) {
  return jsonResponse({ json: payload });
}

function routePath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

import type { StaffConsolePage as StaffConsolePageComponent } from "./staff-console-page.tsx";
import type { workspaceClient as WorkspaceClientInstance } from "./workspace-client.ts";

let StaffConsolePage: typeof StaffConsolePageComponent;
let workspaceClient: typeof WorkspaceClientInstance;

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);
  fetchHarness.install();
  ({ StaffConsolePage } = await import("./staff-console-page.tsx"));
  ({ workspaceClient } = await import("./workspace-client.ts"));
}, 30_000);

afterEach(() => {
  cleanup();
  workspaceClient.queryClient.clear();
  fetchHarness.reset();
});

afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

function historyOnly(handler: () => Response) {
  return (path: string) => (path === historyPath ? handler() : new Response("unavailable", { status: 503 }));
}

async function renderConsole(
  handler: (path: string, method: string, body: unknown) => Response | Promise<Response>,
  options: {
    actions?: ReactNode;
    onReverify?: ReverifySecondFactor;
    createIdempotencyKey?: () => string;
  } = {},
) {
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const path = routePath(request.url);
    if (path === "/rpc/workspace/content") return rpcResponse(defaultPublicContent);
    if (path === "/rpc/workspace/features") return rpcResponse(defaultFeatures);
    if (path === "/rpc/workspace/localization") return rpcResponse(defaultLocalization);
    if (path === "/rpc/workspace/bootstrap") return rpcResponse({ appName: "Lectern", artifactTypes: [] });
    const text = request.method === "POST" ? await request.text() : "";
    const parsedBody: unknown = text.length > 0 ? JSON.parse(text) : undefined;
    return handler(path, request.method, parsedBody);
  });
  const rootRoute = createRootRoute();
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/config",
    component: () => (
      <StaffConsolePage
        {...(options.actions === undefined ? {} : { actions: options.actions })}
        {...(options.onReverify === undefined ? {} : { onReverify: options.onReverify })}
        {...(options.createIdempotencyKey === undefined
          ? {}
          : { createIdempotencyKey: options.createIdempotencyKey })}
      />
    ),
  });
  const workspaceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/app",
    component: () => <p>Workspace destination</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([adminRoute, workspaceRoute]),
    history: createMemoryHistory({ initialEntries: ["/admin/config"] }),
  });
  render(
    <QueryClientProvider client={workspaceClient.queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await router.load();
}

test("renders active version, version history, audit log, and optional actions slot", async () => {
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

  await renderConsole(
    historyOnly(() => jsonResponse(sampleHistory)),
    {
      actions: <button type="button">Custom action</button>,
    },
  );

  await waitFor(() => expect(screen.getByText("Active version").textContent).toBe("Active version"));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Staff console");
  expect(screen.getByText("Active").textContent).toBe("Active");
  expect(screen.getByRole("button", { name: "Custom action" }).textContent).toBe("Custom action");
  expect(screen.getByRole("heading", { level: 2, name: "Version history" }).textContent).toBe("Version history");
  expect(screen.getByRole("heading", { level: 2, name: "Audit log" }).textContent).toBe("Audit log");
  expect(screen.getAllByText("Restore baseline copy")).toHaveLength(2);
  expect(screen.getAllByText("Initial publish")).toHaveLength(2);
  expect(screen.getByText("Rollback").textContent).toBe("Rollback");
  expect(screen.getByText("Publish").textContent).toBe("Publish");
});

test("renders empty version and audit states when no version is published yet", async () => {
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

test("renders the second-factor reverification state and retries on demand", async () => {
  let calls = 0;
  await renderConsole(
    historyOnly(() => {
      calls += 1;
      return calls === 1
        ? jsonResponse(
            { code: "REVERIFICATION_REQUIRED", message: "Verify second factor.", requestId: "req-mfa-1" },
            403,
          )
        : jsonResponse({ activeVersion: 0, versions: [], audit: [] });
    }),
  );
  await waitFor(() =>
    expect(screen.getByText("Second factor required").textContent).toBe("Second factor required"),
  );
  expect(
    screen.getByText("Verify your authenticator code before viewing configuration history.").textContent,
  ).toBe("Verify your authenticator code before viewing configuration history.");
  expect(screen.getByText("Reference: req-mfa-1").textContent).toBe("Reference: req-mfa-1");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() =>
    expect(screen.getByText("No published version yet").textContent).toBe("No published version yet"),
  );
  expect(calls).toBe(2);
});

test("renders the shared not-found state for unauthorized 404 responses", async () => {
  await renderConsole(historyOnly(() => new Response(null, { status: 404 })));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  expect(screen.getByRole("link", { name: "Back to workspace" }).getAttribute("href")).toBe("/app");
});

test("renders the signed-out alert with a sign-in button on 401 responses", async () => {
  await renderConsole(historyOnly(() => new Response(null, { status: 401 })));
  await waitFor(() =>
    expect(screen.getByText(defaultPublicContent.copy.settingsFallbackMessage).textContent).toBe(
      defaultPublicContent.copy.settingsFallbackMessage,
    ),
  );
  expect(screen.getByRole("button", { name: "Sign in" }).textContent).toBe("Sign in");
});

test("renders the error alert with request reference on server failure", async () => {
  await renderConsole(
    historyOnly(() => jsonResponse({ code: "INTERNAL_ERROR", message: "Failed.", requestId: "req-err-9" }, 500)),
  );
  await waitFor(() =>
    expect(screen.getByText("We couldn’t load configuration history. Try again.").textContent).toBe(
      "We couldn’t load configuration history. Try again.",
    ),
  );
  expect(screen.getByText("Reference: req-err-9").textContent).toBe("Reference: req-err-9");
});

function makeKeySequence(...keys: string[]) {
  let index = 0;
  return () => {
    const key = keys[index] ?? `key-fallback-${index}`;
    index += 1;
    return key;
  };
}

function twoVersionHistory(activeVersion = 2) {
  return {
    activeVersion,
    versions: [
      {
        version: 2,
        schemaVersion: 1,
        settings: { ...defaultProductSettings, appName: "Lectern Studio" },
        actorId: "0199f0c0-0000-7000-8000-000000000010",
        sourceVersion: null,
        reason: "Rename product",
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
    audit: [],
  };
}

function commandOutcome(overrides: {
  status?: "delivered" | "pending_delivery";
  activeVersion?: number;
  previousVersion?: number | null;
  resultingVersion: number;
  sourceVersion?: number | null;
  replayed?: boolean;
}) {
  return {
    status: overrides.status ?? "delivered",
    activeVersion: overrides.activeVersion ?? overrides.resultingVersion,
    previousVersion: overrides.previousVersion ?? 2,
    resultingVersion: overrides.resultingVersion,
    sourceVersion: overrides.sourceVersion ?? null,
    replayed: overrides.replayed ?? false,
    skippedAsStale: false,
    envelope: {
      schemaVersion: 1,
      settingsVersion: overrides.resultingVersion,
      settings: { ...defaultProductSettings, appName: "Lectern Next" },
      publishedAt: "2026-12-28T11:00:00.000Z",
    },
  };
}

test("reviews changed fields, publishes with reason and stable idempotency key, and reloads history", async () => {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  let historyCalls = 0;

  await renderConsole(
    (path, method, body) => {
      requests.push({ path, method, body });
      if (path === historyPath) {
        historyCalls += 1;
        return jsonResponse(twoVersionHistory(historyCalls === 1 ? 2 : 3));
      }
      if (path === reviewPath) {
        return jsonResponse({
          activeVersion: 2,
          currentSettings: { ...defaultProductSettings, appName: "Lectern Studio" },
          candidate: { ...defaultProductSettings, appName: "Lectern Next" },
          changedFields: ["appName"],
        });
      }
      if (path === publishPath) {
        return jsonResponse(commandOutcome({ resultingVersion: 3 }));
      }
      return new Response(null, { status: 404 });
    },
    { createIdempotencyKey: makeKeySequence("pub-key-1", "rb-key-1", "pub-key-2", "pub-key-3") },
  );

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Review changes" }).textContent).toBe("Review changes"),
  );

  const draft = screen.getByLabelText("Settings JSON");
  fireEvent.change(draft, {
    target: { value: JSON.stringify({ ...defaultProductSettings, appName: "Lectern Next" }, null, 2) },
  });
  const publishReason = document.getElementById("staff-publish-reason");
  if (!(publishReason instanceof HTMLInputElement)) throw new Error("Missing publish reason input.");
  fireEvent.change(publishReason, { target: { value: "Launch updated name" } });

  fireEvent.click(screen.getByRole("button", { name: "Review changes" }));
  await waitFor(() => expect(screen.getByText("Review summary").textContent).toBe("Review summary"));
  expect(screen.getByText("appName").textContent).toBe("appName");

  fireEvent.click(screen.getByRole("button", { name: "Publish version" }));
  await waitFor(() => expect(screen.getByText("Published version v3.").textContent).toBe("Published version v3."));
  await waitFor(() => expect(historyCalls).toBe(2));

  expect(requests.find((item) => item.path === reviewPath)).toEqual({
    path: reviewPath,
    method: "POST",
    body: { settings: { ...defaultProductSettings, appName: "Lectern Next" } },
  });
  expect(requests.find((item) => item.path === publishPath)).toEqual({
    path: publishPath,
    method: "POST",
    body: {
      expectedVersion: 2,
      idempotencyKey: "pub-key-3",
      settings: { ...defaultProductSettings, appName: "Lectern Next" },
      reason: "Launch updated name",
    },
  });
});

test("rolls back to a retained version with a required reason and idempotency key", async () => {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  let historyCalls = 0;

  await renderConsole(
    (path, method, body) => {
      requests.push({ path, method, body });
      if (path === historyPath) {
        historyCalls += 1;
        return jsonResponse(twoVersionHistory(historyCalls === 1 ? 2 : 3));
      }
      if (path === rollbackPath) {
        return jsonResponse(commandOutcome({ resultingVersion: 3, sourceVersion: 1 }));
      }
      return new Response(null, { status: 404 });
    },
    { createIdempotencyKey: makeKeySequence("pub-key-1", "rb-key-1", "rb-key-2", "rb-key-3") },
  );

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Roll back version" }).textContent).toBe("Roll back version"),
  );

  // Submitting without a reason shows validation error and skips the request.
  fireEvent.click(screen.getByRole("button", { name: "Roll back version" }));
  await waitFor(() =>
    expect(screen.getByText("Enter a reason before rolling back.").textContent).toBe(
      "Enter a reason before rolling back.",
    ),
  );
  expect(requests.some((item) => item.path === rollbackPath)).toBe(false);

  const select = screen.getByLabelText("Source version");
  fireEvent.change(select, { target: { value: "1" } });
  const rollbackReason = document.getElementById("staff-rollback-reason");
  if (!(rollbackReason instanceof HTMLInputElement)) throw new Error("Missing rollback reason input.");
  fireEvent.change(rollbackReason, { target: { value: "Restore baseline" } });

  fireEvent.click(screen.getByRole("button", { name: "Roll back version" }));
  await waitFor(() =>
    expect(screen.getByText("Rolled back to version v1 as v3.").textContent).toBe(
      "Rolled back to version v1 as v3.",
    ),
  );
  await waitFor(() => expect(historyCalls).toBe(2));

  expect(requests.find((item) => item.path === rollbackPath)).toEqual({
    path: rollbackPath,
    method: "POST",
    body: {
      expectedVersion: 2,
      sourceVersion: 1,
      idempotencyKey: "rb-key-3",
      reason: "Restore baseline",
    },
  });
});

test("repairs delivery and handles concurrent publication 409 with reload history", async () => {
  let historyCalls = 0;

  await renderConsole((path) => {
    if (path === historyPath) {
      historyCalls += 1;
      return jsonResponse(twoVersionHistory(2));
    }
    if (path === repairPath) {
      return jsonResponse({ status: "delivered", targetVersion: 2, activeVersion: 2, skippedAsStale: false });
    }
    if (path === publishPath) {
      return jsonResponse({ code: "CONFLICT", message: "Version changed.", requestId: "req-conflict-7" }, 409);
    }
    return new Response(null, { status: 404 });
  });

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Repair delivery" }).textContent).toBe("Repair delivery"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Repair delivery" }));
  await waitFor(() =>
    expect(screen.getByText("Public delivery is up to date at version v2.").textContent).toBe(
      "Public delivery is up to date at version v2.",
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: "Publish version" }));
  await waitFor(() => expect(screen.getByText("Settings changed").textContent).toBe("Settings changed"));
  expect(
    screen.getByText("Another change was published before yours. Reload history before trying again.").textContent,
  ).toBe("Another change was published before yours. Reload history before trying again.");
  expect(screen.getByText("Reference: req-conflict-7").textContent).toBe("Reference: req-conflict-7");

  fireEvent.click(screen.getByRole("button", { name: "Reload history" }));
  await waitFor(() => expect(historyCalls).toBe(2));
});

test("re-verifies second factor on REVERIFICATION_REQUIRED and retries with the exact same idempotency key", async () => {
  const publishBodies: Array<{ idempotencyKey: string; expectedVersion: number; reason?: string | undefined }> =
    [];
  const submittedCodes: string[] = [];
  let publishAttempts = 0;

  const onReverify: ReverifySecondFactor = (code) => {
    submittedCodes.push(code);
    return Promise.resolve(code === "123456" ? { kind: "verified" } : { kind: "incorrect" });
  };

  await renderConsole(
    (path, _method, body) => {
      if (path === historyPath) return jsonResponse(twoVersionHistory(2));
      if (path === publishPath) {
        publishAttempts += 1;
        publishBodies.push(configPublishRequestSchema.parse(body));
        if (publishAttempts === 1) {
          return jsonResponse(
            { code: "REVERIFICATION_REQUIRED", message: "Verify second factor.", requestId: "req-mfa-42" },
            403,
          );
        }
        return jsonResponse(commandOutcome({ resultingVersion: 3, replayed: false }));
      }
      return new Response(null, { status: 404 });
    },
    { onReverify, createIdempotencyKey: makeKeySequence("stable-pub-key", "stable-rb-key", "next-pub-key") },
  );

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Publish version" }).textContent).toBe("Publish version"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Publish version" }));

  await waitFor(() =>
    expect(screen.getByText("Second factor required").textContent).toBe("Second factor required"),
  );
  expect(screen.getByText("Reference: req-mfa-42").textContent).toBe("Reference: req-mfa-42");

  const codeInput = screen.getByLabelText("Authenticator code");
  fireEvent.change(codeInput, { target: { value: "000000" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
  await waitFor(() =>
    expect(screen.getByText(defaultPublicContent.signIn.authenticatorIncorrectBody).textContent).toBe(
      defaultPublicContent.signIn.authenticatorIncorrectBody,
    ),
  );
  expect(publishAttempts).toBe(1);

  fireEvent.change(codeInput, { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
  await waitFor(() => expect(screen.getByText("Published version v3.").textContent).toBe("Published version v3."));

  expect(submittedCodes).toEqual(["000000", "123456"]);
  expect(publishBodies).toHaveLength(2);
  expect(publishBodies[0]?.idempotencyKey).toBe("stable-pub-key");
  expect(publishBodies[1]?.idempotencyKey).toBe("stable-pub-key");
});

test("shows missing permission message on 404 action response and handles readiness ready and unavailable", async () => {
  let readinessCalls = 0;

  await renderConsole((path) => {
    if (path === historyPath) return jsonResponse(twoVersionHistory(2));
    if (path === repairPath) return new Response(null, { status: 404 });
    if (path === readinessPath) {
      readinessCalls += 1;
      return readinessCalls === 1
        ? jsonResponse({ status: "ready" }, 200)
        : jsonResponse({ status: "unavailable" }, 503);
    }
    return new Response(null, { status: 404 });
  });

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Check readiness" }).textContent).toBe("Check readiness"),
  );

  fireEvent.click(screen.getByRole("button", { name: "Repair delivery" }));
  await waitFor(() =>
    expect(screen.getByText("You do not have permission for this action.").textContent).toBe(
      "You do not have permission for this action.",
    ),
  );
  // History table stays visible when a single action lacks permission.
  expect(within(screen.getByRole("region", { name: "Version history" })).getByText("v2").textContent).toBe("v2");

  fireEvent.click(screen.getByRole("button", { name: "Check readiness" }));
  await waitFor(() =>
    expect(screen.getByText("Database readiness check passed.").textContent).toBe(
      "Database readiness check passed.",
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: "Check readiness" }));
  await waitFor(() =>
    expect(screen.getByText("Database readiness check reported unavailable.").textContent).toBe(
      "Database readiness check reported unavailable.",
    ),
  );
});
