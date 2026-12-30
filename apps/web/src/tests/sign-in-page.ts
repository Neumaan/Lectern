import { defaultFeatures, defaultLocalization, defaultPublicContent } from "@acme/config";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { clearLeftoverTimers } from "../../../../tests/fakes/leftover-timers.ts";

export const fetchHarness = createFetchHarness();
export const handoffDeadlineMs = 600;
/** Real-clock tests must never reach the shell deadline; the deadline test sets its own on a fake clock. */
const slowShellDeadlineMs = 10_000;
export const shellDeadlineMs = 2000;
export const clerkDeadlineMs = 4200;
/** The first render waits for the page module's cold import on a busy machine. */
export const firstRenderMs = 5_000;

clearLeftoverTimers();

/** Gives every test of the importing file a fresh sign-in page with the deployment settings it reads. */
beforeEach(() => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__CLERK_PUBLISHABLE_KEY__", `pk_test_${btoa("clerk.lectern.test$")}`);
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", handoffDeadlineMs);
  vi.stubGlobal("__SIGN_IN_CLERK_DEADLINE_MS__", clerkDeadlineMs);
  vi.stubGlobal("__SHELL_DEADLINE_MS__", slowShellDeadlineMs);
  vi.stubGlobal("__THEME_COOKIE_MAX_AGE_SECONDS__", 600);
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
  window.history.replaceState(null, "", "/");
});

export function json(payload: unknown) {
  return new Response(JSON.stringify({ json: payload }), { headers: { "content-type": "application/json" } });
}

export function requestPath(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input)).pathname;
}

export const published = {
  ...defaultPublicContent,
  copy: { ...defaultPublicContent.copy, titleTemplate: "{appName}: {heading}" },
  signIn: {
    ...defaultPublicContent.signIn,
    heading: "Welcome back",
    introEmailOnly: "Studio members sign in with an email code.",
    emailLabel: "Studio email",
    loadingMethods: "Checking how you can sign in…",
  },
};

export function publishedShell(input: RequestInfo | URL) {
  const path = requestPath(input);
  if (path === "/rpc/workspace/content") return json(published);
  if (path === "/rpc/workspace/features") return json({ ...defaultFeatures, googleSignIn: false });
  if (path === "/rpc/workspace/localization") return json({ ...defaultLocalization, locale: "fr" });
  if (path === "/rpc/workspace/theme") return json({});
  if (path === "/private/rpc/account/preferences/get") return json({ theme: "dark" });
  if (path === "/rpc/workspace/bootstrap") return json({ appName: "Studio", artifactTypes: [] });
  return new Response("unexpected request", { status: 500 });
}
