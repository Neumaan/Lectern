// @vitest-environment jsdom
import { defaultFeatures, defaultLocalization, defaultProductSettings, defaultPublicContent } from "@acme/config";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";

const fetchHarness = createFetchHarness();
const historyPath = "/internal/config/history";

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

async function renderConsole(historyHandler: () => Response, actions?: ReactNode) {
  fetchHarness.respondWith((input) => {
    const path = routePath(input);
    if (path === historyPath) return historyHandler();
    if (path === "/rpc/workspace/content") return rpcResponse(defaultPublicContent);
    if (path === "/rpc/workspace/features") return rpcResponse(defaultFeatures);
    if (path === "/rpc/workspace/localization") return rpcResponse(defaultLocalization);
    if (path === "/rpc/workspace/bootstrap") return rpcResponse({ appName: "Lectern", artifactTypes: [] });
    return new Response("unavailable", { status: 503 });
  });
  const rootRoute = createRootRoute();
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/config",
    component: () => <StaffConsolePage actions={actions} />,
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

  await renderConsole(() => jsonResponse(sampleHistory), <button type="button">Custom action</button>);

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
  await renderConsole(() => jsonResponse({ activeVersion: 0, versions: [], audit: [] }));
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
  await renderConsole(() => {
    calls += 1;
    return calls === 1
      ? jsonResponse(
          { code: "REVERIFICATION_REQUIRED", message: "Verify second factor.", requestId: "req-mfa-1" },
          403,
        )
      : jsonResponse({ activeVersion: 0, versions: [], audit: [] });
  });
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
  await renderConsole(() => new Response(null, { status: 404 }));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  expect(screen.getByRole("link", { name: "Back to workspace" }).getAttribute("href")).toBe("/app");
});

test("renders the signed-out alert with a sign-in button on 401 responses", async () => {
  await renderConsole(() => new Response(null, { status: 401 }));
  await waitFor(() =>
    expect(screen.getByText(defaultPublicContent.copy.settingsFallbackMessage).textContent).toBe(
      defaultPublicContent.copy.settingsFallbackMessage,
    ),
  );
  expect(screen.getByRole("button", { name: "Sign in" }).textContent).toBe("Sign in");
});

test("renders the error alert with request reference on server failure", async () => {
  await renderConsole(() =>
    jsonResponse({ code: "INTERNAL_ERROR", message: "Failed.", requestId: "req-err-9" }, 500),
  );
  await waitFor(() =>
    expect(screen.getByText("We couldn’t load configuration history. Try again.").textContent).toBe(
      "We couldn’t load configuration history. Try again.",
    ),
  );
  expect(screen.getByText("Reference: req-err-9").textContent).toBe("Reference: req-err-9");
});
