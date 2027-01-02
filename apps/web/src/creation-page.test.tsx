// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { z } from "zod";
import { makeStarterSubscription } from "./tests/billing-page-helpers.tsx";
import { routePath, rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./creation-page.tsx")).CreationPage);
const original = { text: "Recovered account brief", version: 1, expiresAt: "2027-01-09T08:00:00.000Z" };
const policy = { briefLifetimeMs: 604_800_000, briefMaxLength: 20_000, briefSaveIntervalMs: 3_000 };
const saveBody = z.object({ json: z.object({ text: z.string(), expectedVersion: z.number().nullable() }) });

function respond({ paid = true, conflict = false, dismissed = false } = {}) {
  const writes: { text: string; expectedVersion: number | null }[] = [];
  harness.respondWith(async (request) => {
    const path = routePath(request);
    if (path.endsWith("/billing/overview"))
      return rpcJson({
        salesOpen: true,
        plans: [],
        packs: [],
        subscription: makeStarterSubscription({ paidAccess: paid }),
        credits: { available: 300, usable: paid },
      });
    if (path.endsWith("/account/brief/get"))
      return rpcJson({ brief: original, policy, guidanceDismissed: dismissed });
    if (path.endsWith("/account/brief/guidance")) return rpcJson({ dismissed: !dismissed });
    if (path.endsWith("/account/brief/save")) {
      const input = saveBody.parse(await request.json()).json;
      writes.push(input);
      return rpcJson(
        conflict
          ? { status: "conflict", brief: { ...original, text: "Another tab's work", version: 2 } }
          : { status: "saved", brief: { ...original, text: input.text, version: 2 } },
      );
    }
    return new Response(null, { status: 404 });
  });
  return writes;
}

test("recovers the account brief, shows credits, and keeps submission unavailable", async () => {
  respond();
  const Page = harness.state.page;
  render(<Page />);
  expect((await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Your brief" })).value).toBe(
    original.text,
  );
  expect(screen.getByText("300 credits available").textContent).toBe("300 credits available");
  expect(screen.getByRole("button", { name: "Create deck" }).getAttribute("aria-disabled")).toBe("true");
  expect(
    screen.getByText("Deck creation will be available in a later release. Writing a brief uses no credits.")
      .textContent,
  ).toContain("uses no credits");
  expect(screen.queryByRole("button", { name: "Upload files" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add a link" })).toBeNull();
});

test("bounds autosaves while typing and sends the recovered version", async () => {
  const writes = respond();
  const Page = harness.state.page;
  render(<Page />);
  const brief = await screen.findByRole("textbox", { name: "Your brief" });
  vi.useFakeTimers();
  try {
    fireEvent.change(brief, { target: { value: "First edit" } });
    fireEvent.change(brief, { target: { value: "Final edit" } });
    expect(writes).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(writes).toEqual([{ text: "Final edit", expectedVersion: 1 }]);
    expect(screen.getByRole("status").textContent).toBe("Brief saved");
  } finally {
    vi.useRealTimers();
  }
});

test("a conflict preserves the local text until the owner chooses the other tab's version", async () => {
  respond({ conflict: true });
  const Page = harness.state.page;
  render(<Page />);
  const brief = await screen.findByRole("textbox", { name: "Your brief" });
  if (!(brief instanceof HTMLTextAreaElement)) throw new Error("Expected the brief textarea");
  vi.useFakeTimers();
  try {
    fireEvent.change(brief, { target: { value: "My unsaved work" } });
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(brief.value).toBe("My unsaved work");
    expect(screen.getByRole("alert").textContent).toContain("This brief changed in another tab or device.");
    fireEvent.click(screen.getByRole("button", { name: "Use the saved brief" }));
    expect(brief.value).toBe("Another tab's work");
  } finally {
    vi.useRealTimers();
  }
});

test("an unpaid owner gets a billing recovery action and no editor", async () => {
  respond({ paid: false });
  const Page = harness.state.page;
  render(<Page />);
  expect((await screen.findByRole("link", { name: "Choose a plan" })).getAttribute("href")).toBe("/app/billing");
  expect(screen.queryByRole("textbox", { name: "Your brief" })).toBeNull();
});
