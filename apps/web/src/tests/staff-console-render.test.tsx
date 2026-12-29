// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ReverifySecondFactor } from "../staff-console-actions.tsx";
import { jsonResponse } from "./page-helpers.ts";
import { renderStaffConsole, setupStaffConsoleHarness } from "./staff-console-render.tsx";
import { historyPath, makeKeySequence, repairPath, twoVersionHistory } from "./staff-fixtures.ts";

const harness = setupStaffConsoleHarness();
const { copy, signIn } = defaultPublicContent;

test("mounts the console at /admin/config and hands the handler each decoded API request", async () => {
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  await renderStaffConsole(harness, (path, method, body) => {
    calls.push({ path, method, body });
    if (path === historyPath) return jsonResponse(twoVersionHistory(2));
    return jsonResponse({ status: "delivered", targetVersion: 2, skippedAsStale: false });
  });
  expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(copy.staffConsoleHeading);
  fireEvent.click(await screen.findByRole("button", { name: copy.staffConsoleRepairDeliveryAction }));
  await screen.findByText("Public delivery is up to date at version v2.");
  expect(calls).toEqual([
    { path: historyPath, method: "GET", body: undefined },
    { path: repairPath, method: "POST", body: {} },
  ]);
});

test("passes the actions slot, idempotency keys, and reverification handler to the page", async () => {
  const onReverify = vi.fn<ReverifySecondFactor>(() => Promise.resolve({ kind: "incorrect" }));
  await renderStaffConsole(
    harness,
    (path) =>
      path === historyPath
        ? jsonResponse(twoVersionHistory(2))
        : jsonResponse({ code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-render-1" }, 403),
    {
      actions: <span>Render slot marker</span>,
      createIdempotencyKey: makeKeySequence("render-pub", "render-rb"),
      onReverify,
    },
  );
  expect((await screen.findByText("Render slot marker")).tagName).toBe("SPAN");
  expect(
    [
      `${copy.staffConsoleIdempotencyKeyLabel}: render-pub`,
      `${copy.staffConsoleIdempotencyKeyLabel}: render-rb`,
    ].map((text) => screen.getByText(text).tagName),
  ).toEqual(["P", "P"]);
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleRepairDeliveryAction }));
  const codeInput = await screen.findByLabelText(signIn.authenticatorCodeLabel);
  expect(codeInput.getAttribute("id")).toBe("staff-reverify-code");
  expect(screen.queryByRole("link", { name: copy.signInAgainLabel })).toBeNull();
});

test("routes the not-found workspace link to the /app destination", async () => {
  await renderStaffConsole(harness, () => new Response(null, { status: 404 }));
  fireEvent.click(await screen.findByRole("link", { name: copy.backToWorkspaceLabel }));
  await waitFor(() => expect(screen.getByTestId("workspace-destination").tagName).toBe("MAIN"));
  expect(screen.queryByRole("heading", { name: copy.notFoundHeading })).toBeNull();
});
