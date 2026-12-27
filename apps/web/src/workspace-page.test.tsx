// @vitest-environment jsdom
import { WORKSPACE_SETTINGS_ERROR_MESSAGE, WORKSPACE_SETTINGS_FALLBACK_MESSAGE } from "@acme/api-contract";
import { defaultFeatures, defaultLocalization, defaultPublicContent } from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import type { workspaceClient as WorkspaceClient } from "./workspace-client.ts";
import type { WorkspacePage as WorkspacePageComponent } from "./workspace-page.tsx";

const fetchHarness = createFetchHarness();
let WorkspacePage: typeof WorkspacePageComponent;
let workspaceClient: typeof WorkspaceClient;

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  // Real-clock tests must never reach the shell deadline.
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  // The oRPC link captures globalThis.fetch when the module constructs its client.
  fetchHarness.install();
  ({ WorkspacePage } = await import("./workspace-page.tsx"));
  ({ workspaceClient } = await import("./workspace-client.ts"));
}, 30_000);

afterEach(() => {
  cleanup();
  // The page reads through the shared workspace client, so each test starts from an empty cache.
  workspaceClient.queryClient.clear();
  fetchHarness.reset();
  document.documentElement.lang = "";
  document.documentElement.dir = "";
});

afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status: number) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

function renderWorkspacePage() {
  render(<WorkspacePage />);
}

function defaultMetaResponse(url: string) {
  if (url.includes("/workspace/content")) return jsonResponse({ json: defaultPublicContent }, 200);
  if (url.includes("/workspace/features")) return jsonResponse({ json: defaultFeatures }, 200);
  if (url.includes("/workspace/localization")) return jsonResponse({ json: defaultLocalization }, 200);
  return undefined;
}

test("shows approved error with request reference and recovers on Retry", async () => {
  let bootstrapCalls = 0;
  fetchHarness.respondWith((request) => {
    const url = String(request instanceof Request ? request.url : request);
    const meta = defaultMetaResponse(url);
    if (meta) return meta;
    bootstrapCalls += 1;
    return bootstrapCalls === 1
      ? jsonResponse(
          {
            json: {
              defined: true,
              code: "INTERNAL_SERVER_ERROR",
              status: 500,
              message: "Untrusted server detail",
              data: { code: "INTERNAL_ERROR", message: "Untrusted server detail", requestId: "req-retry-1" },
            },
          },
          500,
        )
      : jsonResponse({ json: { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] } }, 200);
  });
  renderWorkspacePage();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(WORKSPACE_SETTINGS_ERROR_MESSAGE));
  expect(screen.getByRole("alert").textContent).toContain("Reference: req-retry-1");
  expect(screen.getByRole("alert").textContent).not.toContain("Untrusted server detail");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() =>
    expect(screen.getByRole("list", { name: "Available artifact types" }).textContent).toContain("Slides"),
  );
  expect(bootstrapCalls).toBe(2);
});

test("uses fallback copy when response cannot be parsed", async () => {
  fetchHarness.respondWith((request) => {
    const url = String(request instanceof Request ? request.url : request);
    const meta = defaultMetaResponse(url);
    if (meta) return meta;
    return new Response("raw proxy crash", { status: 502 });
  });
  renderWorkspacePage();
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(WORKSPACE_SETTINGS_FALLBACK_MESSAGE),
  );
  expect(screen.getByRole("alert").textContent).not.toContain("raw proxy crash");
  expect(screen.queryByText(/Reference:/)).toBeNull();
});

const customContentPayload = {
  navigation: { ...defaultPublicContent.navigation, publicSiteLabel: "Marketing" },
  copy: { ...defaultPublicContent.copy, workspaceHeading: "Studio", emptyArtifactsMessage: "No types on." },
};

test("renders a custom app name and artifact entries with exact copy", async () => {
  fetchHarness.respondWith((request) => {
    const url = String(request instanceof Request ? request.url : request);
    if (url.includes("/workspace/content")) return jsonResponse({ json: customContentPayload }, 200);
    const meta = defaultMetaResponse(url);
    if (meta) return meta;
    return jsonResponse(
      {
        json: {
          appName: "CustomApp",
          artifactTypes: [
            { key: "slides", label: "Slides" },
            { key: "decks", label: "Decks" },
          ],
        },
      },
      200,
    );
  });
  renderWorkspacePage();
  const list = await screen.findByRole("list", { name: "Available artifact types" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Studio");
  expect(screen.getByRole("navigation", { name: "CustomApp" }).getAttribute("aria-label")).toBe("CustomApp");
  expect(screen.getByRole("link", { name: "CustomApp" }).textContent).toBe("CustomApp");
  expect(screen.getByRole("link", { name: "Marketing" }).getAttribute("href")).toBe("http://127.0.0.1:4321/");
  expect(document.title).toBe("Studio | CustomApp");
  expect([...list.querySelectorAll("li")].map((item) => item.textContent)).toEqual([
    "Slides (slides)",
    "Decks (decks)",
  ]);
});

function respondWithBootstrap(payload: unknown, contentPayload = defaultPublicContent) {
  fetchHarness.respondWith((request) => {
    const url = String(request instanceof Request ? request.url : request);
    if (url.includes("/workspace/content")) return jsonResponse({ json: contentPayload }, 200);
    const meta = defaultMetaResponse(url);
    if (meta) return meta;
    return jsonResponse({ json: payload }, 200);
  });
}

test("falls back to the default app name when settings omit it", async () => {
  respondWithBootstrap({ artifactTypes: [{ key: "decks", label: "Decks" }] });
  renderWorkspacePage();
  const list = await screen.findByRole("list", { name: "Available artifact types" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace");
  expect(screen.getByRole("link", { name: "Lectern" }).textContent).toBe("Lectern");
  expect(document.title).toBe("Workspace | Lectern");
  expect([...list.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Decks (decks)"]);
});

test("shows intentional empty catalog state when zero artifact types are available", async () => {
  respondWithBootstrap({ appName: "Lectern", artifactTypes: [] });
  renderWorkspacePage();
  const status = await screen.findByRole("status");
  expect(status.textContent).toBe("No artifact types are available.");
  expect(screen.queryByRole("alert")).toBeNull();
});

const rtlContentFixture = {
  ...defaultPublicContent,
  copy: {
    ...defaultPublicContent.copy,
    retryLabel: "Try again now",
    referenceLabel: "Ref ID",
    settingsErrorMessage: "Custom recovery notice.",
  },
};
const rtlLocalizationFixture = {
  locale: "ar",
  direction: "rtl",
  currency: "EUR",
  timeZone: "UTC",
  defaultArtifactLanguage: "ar",
};
const gatedFeaturesFixture = {
  helpPage: false,
  publicSiteLink: false,
  artifactCatalog: false,
  themeSync: true,
};
const bootstrapFailurePayload = {
  json: {
    defined: true,
    code: "INTERNAL_SERVER_ERROR",
    status: 500,
    message: "Internal error",
    data: { code: "INTERNAL_ERROR", message: "Internal error", requestId: "req-cfg-1" },
  },
};

test("applies runtime features, localization, and recovery copy without rebuilding", async () => {
  fetchHarness.respondWith((request) => {
    const url = String(request instanceof Request ? request.url : request);
    if (url.includes("/workspace/content")) return jsonResponse({ json: rtlContentFixture }, 200);
    if (url.includes("/workspace/features")) return jsonResponse({ json: gatedFeaturesFixture }, 200);
    if (url.includes("/workspace/localization")) return jsonResponse({ json: rtlLocalizationFixture }, 200);
    return jsonResponse(bootstrapFailurePayload, 500);
  });
  renderWorkspacePage();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Custom recovery notice."));
  expect(screen.getByRole("alert").textContent).toContain("Ref ID: req-cfg-1");
  expect(screen.getByRole("button", { name: "Try again now" })).not.toBeNull();
  expect(document.documentElement.lang).toBe("ar");
  expect(document.documentElement.dir).toBe("rtl");
  expect(screen.queryByRole("link", { name: "Help" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Public site" })).toBeNull();
  expect(screen.queryByRole("list", { name: "Available artifact types" })).toBeNull();
});

test("titles the workspace page with the published title template", async () => {
  const titled = { ...defaultPublicContent.copy, titleTemplate: "{appName} — {heading}" };
  fetchHarness.respondWith((request) => {
    const url = String(request instanceof Request ? request.url : request);
    if (url.includes("/workspace/content"))
      return jsonResponse({ json: { ...defaultPublicContent, copy: titled } }, 200);
    return defaultMetaResponse(url) ?? jsonResponse({ json: { appName: "CustomApp", artifactTypes: [] } }, 200);
  });
  renderWorkspacePage();
  await waitFor(() => expect(document.title).toBe("CustomApp — Workspace"));
});
