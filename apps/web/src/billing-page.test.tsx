// @vitest-environment jsdom
import { mergePublicContent } from "@acme/config";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { z } from "zod";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-page.tsx")).BillingPage);

test("announces loading, a retryable failure and the empty catalog", async () => {
  let retry = false;
  harness.respondWith(() => (retry ? rpcJson({ salesOpen: true, plans: [], packs: [] }) : rpcJson({}, 500)));
  const Page = harness.state.page;
  render(<Page />);
  expect(screen.getByRole("status").textContent).toBe("Loading");
  expect((await screen.findByRole("alert")).textContent).toContain("We couldn't load the plans.");
  retry = true;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("No plans are available.");
  expect(screen.getByRole("status").textContent).toBe("No plans are available.");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("uses published copy and each price's tax setting, even for additional intervals", async () => {
  const content = mergePublicContent({
    copy: {
      billingHeading: "Membership",
      billingRefundRule: "Unused credits are final.",
      taxIncludedLabel: "incl. VAT",
    },
  });
  const plan = {
    key: "custom",
    label: "Custom",
    monthlyCredits: 1456,
    prices: [
      { intervalMonths: 1, usdCents: 1701, taxIncluded: true, forSale: true },
      { intervalMonths: 3, usdCents: 4900, taxIncluded: false, forSale: false },
    ],
  };
  harness.respondWith(() => rpcJson({ salesOpen: true, plans: [plan], packs: [] }), content);
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByRole("heading", { name: "Membership", level: 1 });
  await screen.findByRole("heading", { name: "Custom", level: 2 });
  expect(screen.getByText("1,456 credits per month").textContent).toBe("1,456 credits per month");
  expect(screen.getAllByRole("definition").map((item) => item.textContent)).toEqual([
    "$17.01 incl. VAT",
    "Choose Custom (Monthly)",
    "$49.00 plus tax",
    "Not available yet",
  ]);
  const [buy, ...others] = screen.getAllByRole("button", { name: /Custom/u });
  expect(others).toEqual([]);
  const descriptions = buy?.getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(descriptions.map((id) => document.getElementById(id)?.textContent)).toEqual([
    "$17.01 incl. VAT",
    "Unused credits are final.",
  ]);
  expect(screen.getByText("Every 3 months").tagName).toBe("DT");
  expect(screen.getByText("Unused credits are final.").tagName).toBe("P");
});

test("an expired session signs in again on the way back to billing", async () => {
  harness.respondWith(() => rpcJson({ code: "UNAUTHORIZED", message: "Authentication required." }, 401));
  const Page = harness.state.page;
  render(<Page />);
  const link = await screen.findByRole("link", { name: "Sign in again" });
  expect(link.getAttribute("href")).toBe("/sign-in#billing");
});

test("shows confirming renewal during grace without a payment problem", async () => {
  const subscription = {
    state: "grace",
    paidAccess: true,
    planKey: "starter",
    intervalMonths: 1,
    monthlyCredits: 300,
    renewalStatus: "confirming",
    periodEnd: "2027-02-10T09:00:00.000Z",
    graceEndsAt: "2027-02-17T09:00:00.000Z",
    keptActions: ["view", "delete", "revoke"],
  };
  harness.respondWith(() => rpcJson({ salesOpen: false, plans: [], packs: [], subscription }));
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByText(/Your renewal is being confirmed/u);
  expect(screen.queryByText("Payment problem")).toBeNull();
  expect(screen.getByRole("link", { name: "View credits" }).getAttribute("href")).toBe("/app/billing/credits");
});

test("shows payment problem, current plan panel and card update while hiding plan catalog during grace", async () => {
  const subscription = {
    state: "grace",
    paidAccess: true,
    planKey: "starter",
    intervalMonths: 1,
    monthlyCredits: 300,
    renewalStatus: "failed",
    periodEnd: "2027-02-10T09:00:00.000Z",
    graceEndsAt: "2027-02-17T09:00:00.000Z",
    keptActions: ["view", "delete"],
  };
  harness.respondWith(() => rpcJson({ salesOpen: true, plans: [starterPlan], packs: [], subscription }));
  const Page = harness.state.page;
  render(<Page />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Payment problem");
  expect(alert.textContent).toContain("2027");
  expect(alert.textContent).toContain("view decks, delete decks");
  expect(screen.getByRole("heading", { name: "Starter plan", level: 2 }).textContent).toBe("Starter plan");
  expect(screen.getByRole("button", { name: "Update payment card" }).textContent).toBe("Update payment card");
  expect(screen.queryByRole("button", { name: /Choose Starter/u })).toBeNull();
});

const requestKeyBodySchema = z.object({ json: z.object({ requestKey: z.string() }) });

async function readRequestKey(request: Request) {
  return requestKeyBodySchema.parse(await request.json()).json.requestKey;
}

const starterPlan = {
  key: "starter",
  label: "Starter",
  monthlyCredits: 300,
  prices: [{ intervalMonths: 1, usdCents: 1500, taxIncluded: false, forSale: true }],
};

const activeSub = {
  state: "active",
  paidAccess: true,
  planKey: "starter",
  intervalMonths: 1,
  monthlyCredits: 300,
  renewalStatus: "ok",
  periodEnd: "2027-02-10T09:00:00.000Z",
  keptActions: ["view", "delete", "revoke"],
};

test("cancelling asks for confirmation with end date and kept actions, then calls cancel and refreshes", async () => {
  let cancelled = false;
  const seenKeys: string[] = [];
  harness.respondWith(async (request) => {
    if (request.url.endsWith("/billing/subscription/cancel")) {
      seenKeys.push(await readRequestKey(request));
      cancelled = true;
      return rpcJson({ status: "ok", state: "ending", periodEnd: activeSub.periodEnd });
    }
    const subscription = cancelled ? { ...activeSub, state: "ending", renewalStatus: "cancelled" } : activeSub;
    return rpcJson({ salesOpen: true, plans: [starterPlan], packs: [], subscription });
  });
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByRole("heading", { name: "Starter plan", level: 2 });
  expect(screen.queryByRole("button", { name: /Choose Starter/u })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel plan" }));
  const confirm = await screen.findByRole("heading", { name: "Cancel your plan?" });
  expect(confirm.parentElement?.textContent).toContain("view decks, delete decks, revoke guest links");
  fireEvent.click(screen.getByRole("button", { name: "Keep plan" }));
  expect(screen.queryByRole("heading", { name: "Cancel your plan?" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel plan" }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirm cancellation" }));
  await screen.findByRole("button", { name: "Undo cancellation" });
  expect(seenKeys).toHaveLength(1);
});

test("retrying a failed cancellation reuses the same request key, and undo restores the plan", async () => {
  const ending = { ...activeSub, state: "ending", renewalStatus: "cancelled" };
  let attempts = 0;
  let restored = false;
  const undoKeys: string[] = [];
  harness.respondWith(async (request) => {
    if (request.url.endsWith("/billing/subscription/undo")) {
      undoKeys.push(await readRequestKey(request));
      attempts += 1;
      if (attempts === 1) return rpcJson({}, 503);
      restored = true;
      return rpcJson({ status: "ok", state: "active", periodEnd: ending.periodEnd });
    }
    const subscription = restored ? activeSub : ending;
    return rpcJson({ salesOpen: true, plans: [starterPlan], packs: [], subscription });
  });
  const Page = harness.state.page;
  render(<Page />);
  fireEvent.click(await screen.findByRole("button", { name: "Undo cancellation" }));
  await screen.findByText("We couldn't restore your plan. Try again.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Cancel plan" });
  expect(undoKeys).toHaveLength(2);
  expect(undoKeys[0]).toBe(undoKeys[1]);
});

test("shows refusal feedback when cancellation or undo is refused", async () => {
  const ending = { ...activeSub, state: "ending", renewalStatus: "cancelled" };
  harness.respondWith((request) => {
    if (request.url.endsWith("/billing/subscription/undo")) {
      return rpcJson({ status: "refused", reason: "period_ended" });
    }
    return rpcJson({ salesOpen: true, plans: [starterPlan], packs: [], subscription: ending });
  });
  const Page = harness.state.page;
  render(<Page />);
  fireEvent.click(await screen.findByRole("button", { name: "Undo cancellation" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Your plan has already ended.");
});

test("after a plan has ended, the page offers the plans again", async () => {
  const ended = {
    state: "ended",
    paidAccess: false,
    planKey: "starter",
    intervalMonths: 1,
    monthlyCredits: 300,
    renewalStatus: "cancelled",
    periodEnd: "2027-02-10T09:00:00.000Z",
    keptActions: ["view", "delete", "revoke"],
  };
  harness.respondWith(() => rpcJson({ salesOpen: true, plans: [starterPlan], packs: [], subscription: ended }));
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByText("Paid access has ended");
  expect(screen.getByRole("button", { name: "Choose Starter (Monthly)" }).textContent).toBe(
    "Choose Starter (Monthly)",
  );
});
