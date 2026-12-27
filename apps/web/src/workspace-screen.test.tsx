// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { screen } from "@testing-library/dom";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";

const fetchHarness = createFetchHarness();

const { titleTemplate } = defaultPublicContent.copy;

afterEach(() => {
  cleanup();
  fetchHarness.reset();
  fetchHarness.restore();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("renders workspace navigation and reflects the current screen in the title", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  const { rerender } = render(
    <WorkspaceScreen heading="Workspace" titleTemplate={titleTemplate}>
      Open a workspace page.
    </WorkspaceScreen>,
  );
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace");
  expect(screen.getByRole("main").textContent).toContain("Open a workspace page.");
  expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#workspace-content");
  expect(screen.getByRole("link", { name: "Public site" }).getAttribute("href")).toBe("http://127.0.0.1:4321/");
  expect(screen.getByRole("link", { name: "Help" }).getAttribute("href")).toBe("http://127.0.0.1:4321/help");
  expect(document.title).toBe("Workspace | Lectern");
  expect(screen.getByRole("main").getAttribute("tabindex")).toBe("-1");

  rerender(
    <WorkspaceScreen heading="Workspace unavailable" titleTemplate={titleTemplate}>
      Reload to retry.
    </WorkspaceScreen>,
  );
  expect(screen.getByRole("main").textContent).toContain("Reload to retry.");
  expect(document.title).toBe("Workspace unavailable | Lectern");
});

test("uses relative links when the workspace is served from the public site origin", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", window.location.origin);
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  render(
    <WorkspaceScreen heading="Workspace" titleTemplate={titleTemplate}>
      Same origin.
    </WorkspaceScreen>,
  );
  expect(screen.getByRole("link", { name: "Public site" }).getAttribute("href")).toBe("/");
  expect(screen.getByRole("link", { name: "Help" }).getAttribute("href")).toBe("/help");
});

test("titles the page with the published title template", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  render(
    <WorkspaceScreen appName="Studio" heading="Sign in" titleTemplate="{appName} · {heading}">
      Sign in to continue.
    </WorkspaceScreen>,
  );
  expect(document.title).toBe("Studio · Sign in");
});

test("cancels the published reads when React Query cancels their queries", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const sent = new Map<string, AbortSignal>();
  fetchHarness.respondWith((input, init) => {
    const signal = input instanceof Request ? input.signal : init?.signal;
    if (signal) sent.set(new URL(input instanceof Request ? input.url : String(input)).pathname, signal);
    return new Promise<Response>(() => undefined);
  });
  // The oRPC link captures globalThis.fetch when the module constructs its client.
  fetchHarness.install();
  const { useRuntimeShell } = await import("./workspace-screen.tsx");
  const { workspaceClient } = await import("./workspace-client.ts");
  function Shell() {
    useRuntimeShell();
    return null;
  }
  render(<Shell />);
  const reads = ["/rpc/workspace/content", "/rpc/workspace/features"];
  await waitFor(() => expect(reads.filter((path) => sent.has(path))).toEqual(reads));
  expect(reads.map((path) => sent.get(path)?.aborted)).toEqual([false, false]);
  await workspaceClient.queryClient.cancelQueries();
  expect(reads.map((path) => sent.get(path)?.aborted)).toEqual([true, true]);
});
