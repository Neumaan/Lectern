// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import "./sign-in-form.tsx";
import {
  fetchHarness,
  firstRenderMs,
  handoffDeadlineMs,
  publishedShell,
  requestPath,
} from "./tests/sign-in-page.ts";

test("gives up the workspace session hand-off at the configured deadline", async () => {
  const aborted: string[] = [];
  fetchHarness.respondWith((input) => {
    if (!(input instanceof Request) || requestPath(input) !== "/sign-in/session") return publishedShell(input);
    return new Promise<Response>((_resolve, reject) => {
      input.signal.addEventListener("abort", () => {
        aborted.push(requestPath(input));
        reject(input.signal.reason instanceof Error ? input.signal.reason : new Error("aborted"));
      });
    });
  });
  const { startWorkspaceSession } = await import("./sign-in.tsx");
  await screen.findByLabelText("Studio email", undefined, { timeout: firstRenderMs });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const handoff = startWorkspaceSession("browser-session");
  await vi.advanceTimersByTimeAsync(handoffDeadlineMs - 1);
  expect(aborted).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await expect(handoff).resolves.toBe("unavailable");
  expect(aborted).toEqual(["/sign-in/session"]);
}, 30_000);

test("mirrors the account's theme before the workspace opens, and never blocks sign-in on it", async () => {
  const reported: string[] = [];
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error instanceof Error ? error.message : "?"));
  const answers: Record<string, () => Response> = {
    "/sign-in/session": () => new Response(null, { status: 204 }),
  };
  fetchHarness.respondWith((input) => answers[requestPath(input)]?.() ?? publishedShell(input));
  const { startWorkspaceSession } = await import("./sign-in.tsx");
  await screen.findByLabelText("Studio email", undefined, { timeout: firstRenderMs });
  expect(await startWorkspaceSession("browser-session")).toBe("navigating");
  expect([document.documentElement.dataset["theme"], document.cookie]).toEqual(["dark", "app_theme=dark"]);

  answers["/private/rpc/account/preferences/get"] = () => new Response(null, { status: 503 });
  expect(await startWorkspaceSession("browser-session")).toBe("navigating");
  expect(reported).toEqual(["The workspace opens in the default theme: the account's theme is unavailable."]);
  document.cookie = "app_theme=; Path=/; Max-Age=0";

  answers["/sign-in/session"] = () => new Response(null, { status: 429 });
  expect(await startWorkspaceSession("browser-session")).toBe("rate-limited");
}, 30_000);
