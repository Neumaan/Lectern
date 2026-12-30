// @vitest-environment jsdom
import { defaultAuthorshipTheme, defaultPublicContent } from "@acme/config";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { frontendClerkToken } from "../../../tests/fakes/clerk.ts";
import * as frontendApi from "../../../tests/fakes/clerk-frontend-api.ts";
import "./sign-in-form.tsx";
import {
  clerkDeadlineMs,
  fetchHarness,
  firstRenderMs,
  json,
  published,
  publishedShell,
  requestPath,
  shellDeadlineMs,
} from "./tests/sign-in-page.ts";

test("shows the published sign-in copy and offers only the sign-in methods the features enable", async () => {
  fetchHarness.respondWith(publishedShell);
  await import("./sign-in.tsx");
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back"), {
    timeout: firstRenderMs,
  });
  expect(await screen.findByLabelText("Studio email")).not.toBeNull();
  expect(screen.getByText("Studio members sign in with an email code.").tagName).toBe("P");
  expect(screen.getByText(defaultPublicContent.signIn.recoveryNotice).tagName).toBe("P");
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  await waitFor(() => expect(document.title).toBe("Studio: Welcome back"));
  expect(document.documentElement.lang).toBe("fr");
}, 30_000);

/** Answers every shell read except `held`, which waits until the returned release is called. */
async function loadWithHeldRead(held: string) {
  let release: () => void = () => undefined;
  const answer = new Promise<void>((resolve) => {
    release = resolve;
  });
  fetchHarness.respondWith(async (input) => {
    if (requestPath(input) === held) await answer;
    return publishedShell(input);
  });
  await import("./sign-in.tsx");
  return release;
}

test("holds the sign-in methods back until the published features arrive", async () => {
  const release = await loadWithHeldRead("/rpc/workspace/features");
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back"), {
    timeout: firstRenderMs,
  });
  expect(screen.queryByLabelText("Studio email")).toBeNull();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Checking how you can sign in…");
  release();
  expect(await screen.findByLabelText("Studio email")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
}, 30_000);

test("holds the sign-in methods back until the published copy arrives, so the default copy never shows", async () => {
  const release = await loadWithHeldRead("/rpc/workspace/content");
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Loading sign-in options…"), {
    timeout: firstRenderMs,
  });
  const { orpc, queryClient } = (await import("./workspace-client.ts")).workspaceClient;
  await waitFor(() =>
    expect(queryClient.getQueryState(orpc.workspace.features.queryKey())?.status).toBe("success"),
  );
  // The features answered; let their batched query notification reach the page. The methods still wait for the
  // copy their labels use.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(screen.queryByLabelText("Email address")).toBeNull();
  expect(screen.queryByRole("button", { name: defaultPublicContent.signIn.sendCodeLabel })).toBeNull();
  release();
  expect(await screen.findByLabelText("Studio email")).not.toBeNull();
  expect(screen.queryByLabelText("Email address")).toBeNull();
}, 30_000);

async function untilRequested(paths: string[], expected: number) {
  // Query notifications run on zero-delay timers, which the fake clock holds until it advances.
  // Runs zero-delay timers only, so the clock never moves toward the deadline while the page loads.
  for (let turn = 0; paths.length < expected; turn += 1) {
    if (turn === 10_000) throw new Error(`The page sent ${paths.length} of ${expected} shell reads.`);
    await vi.advanceTimersByTimeAsync(0);
  }
}

/** Stalls the published content and features reads, records what the page reports, and runs a fake clock. */
function stalledShell() {
  const reported: string[] = [];
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error instanceof Error ? error.message : "?"));
  const stalled: string[] = [];
  fetchHarness.respondWith((input) => {
    const path = requestPath(input);
    if (path !== "/rpc/workspace/content" && path !== "/rpc/workspace/features") return publishedShell(input);
    stalled.push(path);
    return new Promise<Response>(() => undefined);
  });
  vi.stubGlobal("__SHELL_DEADLINE_MS__", shellDeadlineMs);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  return { reported, stalled };
}

/** At the deadline the page offers the default methods and reports both fallbacks. */
async function expectDefaultMethodsReported(reported: string[]) {
  // vi.waitFor moves the fake clock between checks, so the query results reach the page.
  await vi.waitFor(() => expect(screen.getByLabelText("Email address")).not.toBeNull());
  expect(screen.getByRole("button", { name: "Continue with Google" })).not.toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
  expect(reported.toSorted()).toEqual([
    "The page uses the default content: the published content did not arrive within 2000 ms.",
    "The page uses the default features: the published features did not arrive within 2000 ms.",
  ]);
}

test("falls back to the default sign-in methods when the published shell misses its deadline", async () => {
  const { reported, stalled } = stalledShell();
  await import("./sign-in.tsx");
  await untilRequested(stalled, 2);
  await vi.advanceTimersByTimeAsync(shellDeadlineMs - 1);
  expect(screen.getByRole("status").textContent).toBe("Loading sign-in options…");
  expect(screen.queryByLabelText("Email address")).toBeNull();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  expect(reported).toEqual([]);

  await vi.advanceTimersByTimeAsync(1);
  await expectDefaultMethodsReported(reported);
}, 30_000);

test("still offers the default sign-in methods at the deadline when the browser is offline at load", async () => {
  const { reported, stalled } = stalledShell();
  onlineManager.setOnline(false);
  try {
    await import("./sign-in.tsx");
    // A read paused for the offline browser would never be sent, and its deadline would never start.
    await untilRequested(stalled, 2);
    // StrictMode's remount cancels the first reads and sends them again.
    expect(new Set(stalled)).toEqual(new Set(["/rpc/workspace/content", "/rpc/workspace/features"]));
    await vi.advanceTimersByTimeAsync(shellDeadlineMs);
    await expectDefaultMethodsReported(reported);
  } finally {
    onlineManager.setOnline(true);
  }
}, 30_000);

test("shows the published theme on the public sign-in page", async () => {
  const theme = structuredClone(defaultAuthorshipTheme);
  theme.light.primary = "#123456";
  fetchHarness.respondWith((input) =>
    requestPath(input) === "/rpc/workspace/theme" ? json({ theme }) : publishedShell(input),
  );
  await import("./sign-in.tsx");
  await waitFor(() => expect(document.documentElement.getAttribute("style")).toContain("#123456"), {
    timeout: firstRenderMs,
  });
  document.documentElement.removeAttribute("style");
}, 30_000);

test("bounds every sign-in provider request by the deployment's Clerk deadline", async () => {
  const provider: string[] = [];
  fetchHarness.respondWith((input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "clerk.lectern.test") return publishedShell(input);
    provider.push(url.pathname);
    return new Response("down", { status: 503 });
  });
  // The real timeout still runs; the spy only records the deadline each provider request asks for.
  const timeouts = vi.spyOn(AbortSignal, "timeout");
  try {
    await import("./sign-in.tsx");
    const field = await screen.findByLabelText("Studio email", undefined, { timeout: firstRenderMs });
    fireEvent.change(field, { target: { value: "tester@lectern.test" } });
    fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.signIn.sendCodeLabel }));
    // The page reports the provider unavailable once its client gives up loading.
    expect(await screen.findByText(defaultPublicContent.signIn.unavailableTitle)).not.toBeNull();
    expect(provider.length).toBeGreaterThan(0);
    expect(timeouts.mock.calls).toEqual(provider.map(() => [clerkDeadlineMs]));
  } finally {
    timeouts.mockRestore();
  }
}, 30_000);

test("signs up on /sign-up after the terms notice, whatever destination the link names", async () => {
  window.history.replaceState(null, "", "/sign-up?redirect_url=https%3A%2F%2Fevil.example&returnTo=%2Fapp%2Fx");
  const api = frontendApi.createClerkFrontendApi(window.location.origin);
  const handoffs: string[] = [];
  const themeReads: string[] = [];
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === frontendApi.clerkFrontendApiOrigin) return api.respond(request);
    const path = requestPath(input);
    if (path === "/private/rpc/account/preferences/get") themeReads.push(path);
    if (path !== "/sign-in/session") return publishedShell(input);
    handoffs.push(request.headers.get("authorization") ?? "none");
    return new Response(null, { status: 204 });
  });
  const copy = published.signIn;
  await import("./sign-in.tsx");
  const field = await screen.findByLabelText("Studio email", undefined, { timeout: firstRenderMs });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create an account");
  const send = screen.getByRole("button", { name: copy.sendCodeLabel });
  expect(screen.getByText(copy.termsNotice).compareDocumentPosition(send)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  fireEvent.change(field, { target: { value: frontendApi.approvedTester } });
  fireEvent.click(send);
  const refusal = await screen.findByRole("alert", undefined, { timeout: firstRenderMs });
  expect(refusal.textContent).toBe(`${copy.refusedTitle}${copy.refusedBody}`);
  fireEvent.change(field, { target: { value: frontendApi.newCustomer } });
  fireEvent.click(send);
  const code = await screen.findByLabelText(copy.codeLabel, undefined, { timeout: firstRenderMs });
  fireEvent.change(code, { target: { value: frontendApi.fixtureCodes.valid } });
  fireEvent.click(screen.getByRole("button", { name: copy.verifyLabel }));
  const { name, subject } = frontendApi.newCustomerSession;
  const session = `Bearer ${frontendClerkToken(window.location.origin, name, subject)}`;
  await waitFor(() => expect(handoffs).toEqual([session]), { timeout: firstRenderMs });
  // The page reads the account theme after the handoff. Unawaited, that request reaches the next test.
  await waitFor(() => expect(themeReads).toHaveLength(1), { timeout: firstRenderMs });
  expect(api.calls.filter((call) => call.includes("sign_ups"))).toHaveLength(4);
}, 30_000);

test("refuses to start without the sign-in root element", async () => {
  document.getElementById("root")?.remove();
  await expect(import("./sign-in.tsx")).rejects.toThrow("Sign-in root element is missing.");
  expect(fetchHarness.callCount).toBe(0);
});
