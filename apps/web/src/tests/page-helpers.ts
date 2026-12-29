import type { PublicFieldIssue } from "@acme/api-contract";
import { defaultFeatures, defaultLocalization, defaultPublicContent } from "@acme/config";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import type { workspaceClient as WorkspaceClient } from "../workspace-client.ts";

export function jsonResponse(payload: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function rpcJson(payload: unknown, status = 200) {
  return jsonResponse({ json: payload }, status);
}

export function shellMetaResponse(url: string, content = defaultPublicContent) {
  if (url.includes("/workspace/content")) return rpcJson(content);
  if (url.includes("/workspace/features")) return rpcJson(defaultFeatures);
  if (url.includes("/workspace/localization")) return rpcJson(defaultLocalization);
  if (url.includes("/workspace/theme")) return rpcJson({});
  if (url.includes("/workspace/bootstrap")) return rpcJson({ appName: "Lectern", artifactTypes: [] });
  return undefined;
}

/** The API's own text for a field. No page shows it: each picks published copy by the issue's code. */
const serverFieldText = "server text the page must not show";

export function validationErrorRpc(
  path: string,
  issue: Pick<PublicFieldIssue, "code" | "limit">,
  requestId = "req-val-1",
) {
  return rpcJson(
    {
      defined: true,
      code: "BAD_REQUEST",
      status: 400,
      message: "Check the highlighted fields and try again.",
      data: {
        code: "VALIDATION_ERROR",
        message: "Check the highlighted fields and try again.",
        requestId,
        issues: [{ path, message: serverFieldText, ...issue }],
      },
    },
    400,
  );
}

export function routePath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

export function createTestFetch() {
  return createFetchHarness();
}

export async function submitField(label: string, value: string, times = 1) {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  const form = field.closest("form");
  if (form === null) throw new Error("The field is not inside a form.");
  await act(() => {
    // Repeated submissions land before the first request settles.
    for (let submitted = 0; submitted < times; submitted += 1) fireEvent.submit(form);
    return Promise.resolve();
  });
}

export function setupPageHarness<Page>(load: () => Promise<Page>) {
  const fetchHarness = createTestFetch();
  let loaded: { page: Page; client: typeof WorkspaceClient } | undefined;
  beforeAll(async () => {
    fetchHarness.install();
    const page = await loadPageModule(load);
    const { workspaceClient: client } = await import("../workspace-client.ts");
    loaded = { page, client };
  }, 30_000);
  afterEach(() => {
    cleanup();
    loaded?.client.queryClient.clear();
    fetchHarness.reset();
  });
  afterAll(() => {
    fetchHarness.restore();
    vi.unstubAllGlobals();
  });
  return {
    fetchHarness,
    get state() {
      if (loaded === undefined) throw new Error("Page harness not initialized.");
      return loaded;
    },
    respondWith(handler: (request: Request) => Response | Promise<Response>, content = defaultPublicContent) {
      fetchHarness.respondWith((input, init) => {
        const request = new Request(input, init);
        return shellMetaResponse(request.url, content) ?? handler(request);
      });
    },
  };
}

export function expectSessionExpiredAlert(alert: HTMLElement) {
  expect(alert.textContent).toContain(defaultPublicContent.copy.sessionExpiredHeading);
  expect(alert.textContent).toContain(defaultPublicContent.copy.sessionExpiredBody);
  const link = alert.querySelector("a");
  expect(link?.textContent).toBe(defaultPublicContent.copy.signInAgainLabel);
  expect(link?.getAttribute("href")).toBe("/sign-in");
}

export function expectRateLimitedAlert(alert: HTMLElement) {
  expect(alert.textContent).toContain(defaultPublicContent.copy.rateLimitedHeading);
  expect(alert.textContent).toContain(defaultPublicContent.copy.rateLimitedBody);
  expect(alert.querySelector("button")?.textContent).toBe(defaultPublicContent.copy.retryLabel);
}

function loadPageModule<T>(load: () => Promise<T>) {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  vi.stubGlobal("__THEME_COOKIE_MAX_AGE_SECONDS__", 600);
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);
  return load();
}

/** Records each session token a sign-in form hands over, as a sign-in that then opens the workspace. */
export function recordSignIns() {
  const signedIn: string[] = [];
  const onSignedIn = (token: string) => {
    signedIn.push(token);
    return Promise.resolve("navigating" as const);
  };
  return { signedIn, onSignedIn };
}
