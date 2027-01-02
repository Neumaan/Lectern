// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { makeStarterSubscription } from "./tests/billing-page-helpers.tsx";
import { routePath, rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./workspace-page.tsx")).WorkspacePage);
const plans = [
  {
    key: "starter",
    label: "Starter",
    monthlyCredits: 300,
    prices: [
      { intervalMonths: 1, usdCents: 1500, taxIncluded: false, forSale: true },
      { intervalMonths: 12, usdCents: 14900, taxIncluded: false, forSale: true },
    ],
  },
];
const remembered = { choices: { plan: "starter", interval: "annual" }, unavailable: [], expired: false };

function respond(subscription?: ReturnType<typeof makeStarterSubscription>, choices: unknown = remembered) {
  harness.respondWith((request) => {
    if (routePath(request) === "/onboarding/choices") return Response.json(choices);
    if (routePath(request).endsWith("/billing/overview"))
      return rpcJson({ salesOpen: true, plans, packs: [], ...(subscription ? { subscription } : {}) });
    if (routePath(request).endsWith("/account/brief/get"))
      return rpcJson({
        brief: null,
        guidanceDismissed: false,
        policy: { briefLifetimeMs: 604800000, briefMaxLength: 20000, briefSaveIntervalMs: 3000 },
      });
    return new Response(null, { status: 404 });
  });
}

test("a new owner sees changeable plans with the remembered annual interval selected", async () => {
  respond();
  const Page = harness.state.page;
  render(<Page />);
  expect((await screen.findByRole("radio", { name: /Starter/ })).getAttribute("value")).toBe("starter");
  expect(screen.getByRole("combobox", { name: "Billing interval" }).getAttribute("aria-label")).toBe(
    "Billing interval",
  );
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Billing interval" }).value).toBe("12");
  expect(screen.getByRole("button", { name: "Continue to checkout" }).hasAttribute("disabled")).toBe(false);
  expect(screen.queryByRole("link", { name: "Create a deck" })).toBeNull();
});

test("changed terms require explicit confirmation before checkout", async () => {
  respond(undefined, {
    ...remembered,
    originalPrice: { usdCents: 12000, taxIncluded: true, monthlyCredits: 100 },
    currentPrice: { usdCents: 14900, taxIncluded: false, monthlyCredits: 300 },
  });
  const Page = harness.state.page;
  render(<Page />);
  const confirm = await screen.findByRole("checkbox", { name: "I accept the updated subscription terms" });
  expect(screen.getByRole("button", { name: "Continue to checkout" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByText(/120.00/).textContent).toContain("120.00");
  fireEvent.click(confirm);
  expect(screen.getByRole("button", { name: "Continue to checkout" }).hasAttribute("disabled")).toBe(false);
});

test("a paid subscriber sees creation and can continue a remembered template", async () => {
  respond(makeStarterSubscription(), {
    choices: { template: "quarterly-review" },
    unavailable: [],
    expired: false,
  });
  const Page = harness.state.page;
  render(<Page />);
  expect((await screen.findByRole("link", { name: "Create a deck" })).getAttribute("href")).toBe("/app/create");
  expect(screen.getByRole("link", { name: "Continue with this template" }).getAttribute("href")).toBe(
    "/app/create",
  );
  expect(screen.queryByRole("button", { name: "Continue to checkout" })).toBeNull();
});

test("an ended subscription explains retained access without first purchase wording", async () => {
  respond(makeStarterSubscription({ state: "ended", paidAccess: false }));
  const Page = harness.state.page;
  render(<Page />);
  expect((await screen.findByText(/view decks, delete decks, revoke guest links/)).textContent).toBe(
    "Without paid access, you can still: view decks, delete decks, revoke guest links.",
  );
  expect(screen.queryByText("Choose your first plan")).toBeNull();
  expect(screen.queryByRole("link", { name: "Create a deck" })).toBeNull();
});
