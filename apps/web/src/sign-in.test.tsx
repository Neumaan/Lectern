// @vitest-environment jsdom
import { defaultFeatures, defaultLocalization, defaultPublicContent } from "@acme/config";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";

const fetchHarness = createFetchHarness();
const handoffDeadlineMs = 600;
/** The first render waits for the page module's cold import on a busy machine. */
const firstRenderMs = 5_000;

beforeEach(() => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__CLERK_PUBLISHABLE_KEY__", `pk_test_${btoa("clerk.lectern.test$")}`);
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", handoffDeadlineMs);
  vi.stubGlobal("__CLERK_DEADLINE_MS__", 1500);
  // The oRPC link captures globalThis.fetch when the module constructs its client.
  fetchHarness.install();
  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  fetchHarness.reset();
  fetchHarness.restore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function json(payload: unknown) {
  return new Response(JSON.stringify({ json: payload }), { headers: { "content-type": "application/json" } });
}

function requestPath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

const published = {
  ...defaultPublicContent,
  copy: { ...defaultPublicContent.copy, titleTemplate: "{appName}: {heading}" },
  signIn: {
    ...defaultPublicContent.signIn,
    heading: "Welcome back",
    introEmailOnly: "Studio members sign in with an email code.",
    emailLabel: "Studio email",
  },
};

function publishedShell(input: RequestInfo | URL) {
  const path = requestPath(input);
  if (path === "/rpc/workspace/content") return json(published);
  if (path === "/rpc/workspace/features") return json({ ...defaultFeatures, googleSignIn: false });
  if (path === "/rpc/workspace/localization") return json({ ...defaultLocalization, locale: "fr" });
  if (path === "/rpc/workspace/bootstrap") return json({ appName: "Studio", artifactTypes: [] });
  return new Response("unexpected request", { status: 500 });
}

test("shows the published sign-in copy and offers only the sign-in methods the features enable", async () => {
  fetchHarness.respondWith(publishedShell);
  await import("./sign-in.tsx");
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back"), {
    timeout: firstRenderMs,
  });
  expect(await screen.findByLabelText("Studio email")).not.toBeNull();
  expect(screen.getByText("Studio members sign in with an email code.").tagName).toBe("P");
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  await waitFor(() => expect(document.title).toBe("Studio: Welcome back"));
  expect(document.documentElement.lang).toBe("fr");
}, 30_000);

test("holds the sign-in methods back until the published features arrive", async () => {
  let release: () => void = () => undefined;
  const features = new Promise<void>((resolve) => {
    release = resolve;
  });
  fetchHarness.respondWith(async (input) => {
    if (requestPath(input) === "/rpc/workspace/features") await features;
    return publishedShell(input);
  });
  await import("./sign-in.tsx");
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back"), {
    timeout: firstRenderMs,
  });
  expect(screen.queryByLabelText("Studio email")).toBeNull();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  release();
  expect(await screen.findByLabelText("Studio email")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
}, 30_000);

test("gives up the workspace session hand-off at the configured deadline", async () => {
  const aborted: string[] = [];
  fetchHarness.respondWith(
    (input) =>
      new Promise<Response>((_resolve, reject) => {
        if (!(input instanceof Request)) return;
        input.signal.addEventListener("abort", () => {
          aborted.push(new URL(input.url).pathname);
          reject(input.signal.reason instanceof Error ? input.signal.reason : new Error("aborted"));
        });
      }),
  );
  const { startWorkspaceSession } = await import("./sign-in.tsx");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const handoff = startWorkspaceSession("browser-session");
  await vi.advanceTimersByTimeAsync(handoffDeadlineMs - 1);
  expect(aborted).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await expect(handoff).resolves.toBe(false);
  expect(aborted).toEqual(["/sign-in/session"]);
});
