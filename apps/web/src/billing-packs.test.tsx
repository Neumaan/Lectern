// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { makeStarterSubscription, smallCreditPack } from "./tests/billing-page-helpers.tsx";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-page.tsx")).BillingPage);

test("shows pack credits, price, expiry date and no-refund rule before checkout", async () => {
  const subscription = makeStarterSubscription({ periodEnd: "2027-02-10T09:00:00.000Z" });
  harness.respondWith(() => rpcJson({ salesOpen: true, plans: [], packs: [smallCreditPack], subscription }));
  const Page = harness.state.page;
  render(<Page />);
  const buy = await screen.findByRole("button", { name: "Buy 100 credits" });
  const descriptions = (buy.getAttribute("aria-describedby") ?? "").split(" ");
  const texts = descriptions.map((id) => document.getElementById(id)?.textContent ?? "");
  expect(texts).toEqual([
    "$6.00 plus tax",
    expect.stringMatching(/^Expires /u),
    expect.stringContaining("nonrefundable"),
  ]);
});

test("shows unusable credits notice after access ends and refuses pack purchase", async () => {
  const subscription = makeStarterSubscription({
    state: "ended",
    paidAccess: false,
    renewalStatus: "failed",
    periodEnd: "2027-01-10T09:00:00.000Z",
  });
  harness.respondWith(() =>
    rpcJson({
      salesOpen: true,
      plans: [],
      packs: [smallCreditPack],
      subscription,
      credits: { available: 100, usable: false },
    }),
  );
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByText(/100 credits remain, but cannot be used without paid access/u);
  expect(screen.queryByRole("button", { name: "Buy 100 credits" })).toBeNull();
  expect(screen.getByText("Paid access is required to buy a credit pack.").textContent).toBe(
    "Paid access is required to buy a credit pack.",
  );
});
