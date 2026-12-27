// @vitest-environment jsdom
import { defaultFeatures, defaultPublicContent, mergeLocalization, mergePublicContent } from "@acme/config";
import { screen } from "@testing-library/dom";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";

const fetchHarness = createFetchHarness();

const { titleTemplate } = defaultPublicContent.copy;
const { uiLabels } = defaultPublicContent;

// The shell renders the UI kit. Transforming the kit once here keeps each test's fresh import inside its timeout.
beforeAll(async () => {
  await import("@acme/ui");
}, 30_000);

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
    <WorkspaceScreen heading="Workspace" titleTemplate={titleTemplate} uiLabels={uiLabels}>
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
    <WorkspaceScreen heading="Workspace unavailable" titleTemplate={titleTemplate} uiLabels={uiLabels}>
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
    <WorkspaceScreen heading="Workspace" titleTemplate={titleTemplate} uiLabels={uiLabels}>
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
    <WorkspaceScreen appName="Studio" heading="Sign in" titleTemplate="{appName} · {heading}" uiLabels={uiLabels}>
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

test("renders UI kit components with the published labels and localization", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const content = mergePublicContent({ uiLabels: { loading: "Chargement" } });
  const localization = mergeLocalization({ locale: "de-DE", dateStyle: "short" });
  fetchHarness.respondWith((input) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    const published: Record<string, unknown> = {
      "/rpc/workspace/content": content,
      "/rpc/workspace/features": defaultFeatures,
      "/rpc/workspace/localization": localization,
    };
    const json = published[path];
    return json === undefined
      ? new Response(null, { status: 404 })
      : new Response(JSON.stringify({ json }), { status: 200, headers: { "content-type": "application/json" } });
  });
  fetchHarness.install();
  const { useRuntimeShell, WorkspaceScreen } = await import("./workspace-screen.tsx");
  // The shell imports its own copy of the kit after the module reset, so the page uses that copy's components.
  const { DatePicker, Spinner } = await import("@acme/ui");
  function Page() {
    const { screen: shell } = useRuntimeShell();
    return (
      <WorkspaceScreen {...shell} heading="Workspace">
        <Spinner />
        <DatePicker month={12} onSelectDay={() => undefined} selectedDay={27} year={2026} />
      </WorkspaceScreen>
    );
  }
  render(<Page />);
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Chargement"));
  await waitFor(() => expect(screen.getByRole("button", { name: "27.12.26" }).textContent).toBe("27.12.26"));
});
