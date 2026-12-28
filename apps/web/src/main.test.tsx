// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { defaultPublicContent } from "@acme/config";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";

const fetchHarness = createFetchHarness();
const shellDeadlineMs = 2000;
/** What the pages report through `reportError` when a published read falls back to its default. */
let reported: string[] = [];
/** The root `main.tsx` mounts for itself. `cleanup()` only unmounts what `render` mounted. */
let workspaceRoot: { unmount(): void } | undefined;

beforeEach(() => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  reported = [];
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error instanceof Error ? error.message : "?"));
  // The oRPC link captures globalThis.fetch when the module constructs its client.
  fetchHarness.install();
});

afterEach(() => {
  act(() => workspaceRoot?.unmount());
  workspaceRoot = undefined;
  cleanup();
  fetchHarness.reset();
  fetchHarness.restore();
  vi.useRealTimers();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function mountWorkspace() {
  window.history.replaceState(null, "", "/missing");
  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
  const page = await import("./main.tsx");
  workspaceRoot = page.workspaceRoot;
  return page;
}

test("refuses to mount without the workspace root element", async () => {
  document.body.innerHTML = "";
  await expect(import("./main.tsx")).rejects.toThrow("Workspace root element is missing.");
}, 30_000);

test("renders the not-found page, opens the lazy workspace page, and offers a reload fallback", async () => {
  const { router } = await mountWorkspace();
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  expect(screen.getByText("This address does not match a workspace page.").tagName).toBe("P");
  const link = screen.getByRole("link", { name: "Back to workspace" });
  expect(link.getAttribute("href")).toBe("/app");
  const { workspacePage } = await import("./workspace-page.tsx");
  fireEvent.click(link);
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace"), {
    timeout: 5_000,
  });
  expect(screen.getByText("Visit the Help center for documentation.").tagName).toBe("P");
  expect(router.state.location.pathname).toBe("/app");
  expect(document.title).toBe("Workspace | Lectern");
  expect(workspacePage.options.id).toBe("/app");

  cleanup();
  document.body.innerHTML = "";
  const { WorkspaceUnavailable } = await import("./workspace-recovery.tsx");
  const reload = vi.fn();
  render(<WorkspaceUnavailable reload={reload} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace unavailable");
  expect(screen.getByText("Reload the workspace to try again.").tagName).toBe("P");
  expect(document.title).toBe("Workspace unavailable | Lectern");
  fireEvent.click(screen.getByRole("button", { name: "Reload workspace" }));
  expect(reload).toHaveBeenCalledTimes(1);
}, 30_000);

test("reloads the page through the browser location by default", async () => {
  await mountWorkspace();
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  cleanup();
  const { reloadPage, WorkspaceUnavailable } = await import("./workspace-recovery.tsx");
  render(<WorkspaceUnavailable />);
  expect(screen.getByRole("button", { name: "Reload workspace" }).getAttribute("type")).toBe("button");
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  try {
    reloadPage();
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
}, 30_000);

function rpc(payload: unknown) {
  return new Response(JSON.stringify({ json: payload }), { headers: { "content-type": "application/json" } });
}

function rpcPath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

test("titles the workspace pages with the published title template", async () => {
  const copy = { ...defaultPublicContent.copy, titleTemplate: "{heading} · {appName}" };
  fetchHarness.respondWith((input) => {
    const path = rpcPath(input);
    if (path === "/rpc/workspace/content") return rpc({ ...defaultPublicContent, copy });
    if (path === "/rpc/workspace/bootstrap") return rpc({ appName: "Studio", artifactTypes: [] });
    return new Response("unavailable", { status: 503 });
  });
  await mountWorkspace();
  await waitFor(() => expect(document.title).toBe("Page not found · Studio"), { timeout: 5_000 });
}, 30_000);

test("reports the workspace pages' shell fallbacks once the published shell misses its deadline", async () => {
  vi.stubGlobal("__SHELL_DEADLINE_MS__", shellDeadlineMs);
  const stalled: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = rpcPath(input);
    if (path !== "/rpc/workspace/content" && path !== "/rpc/workspace/features") return rpc({});
    stalled.push(path);
    return new Promise<Response>(() => undefined);
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  await mountWorkspace();
  for (let turn = 0; stalled.length < 2; turn += 1) {
    if (turn === 10_000) throw new Error(`The page sent ${stalled.length} of 2 shell reads.`);
    await vi.advanceTimersByTimeAsync(0);
  }
  await vi.advanceTimersByTimeAsync(shellDeadlineMs - 1);
  expect(reported).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await vi.waitFor(() => expect(reported).toHaveLength(2));
  expect(reported.toSorted()).toEqual([
    "The page uses the default content: the published content did not arrive within 2000 ms.",
    "The page uses the default features: the published features did not arrive within 2000 ms.",
  ]);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found");
}, 30_000);
