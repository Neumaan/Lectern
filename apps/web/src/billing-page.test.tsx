// @vitest-environment jsdom
import { mergePublicContent } from "@acme/config";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-page.tsx")).BillingPage);

test("announces loading, a retryable failure and the empty catalog", async () => {
  let retry = false;
  harness.respondWith(() => (retry ? rpcJson({ salesOpen: true, plans: [] }) : rpcJson({}, 500)));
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
  harness.respondWith(() => rpcJson({ salesOpen: true, plans: [plan] }), content);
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
