// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { routePath, rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-page.tsx")).BillingPage);
const prices = [1, 12].map((intervalMonths) => ({
  intervalMonths,
  usdCents: 1_500 * intervalMonths,
  taxIncluded: false,
  forSale: true,
}));
const plans = [{ key: "starter", label: "Starter", monthlyCredits: 300, prices }];
const sentSchema = z.object({ json: z.record(z.string(), z.unknown()) });

afterEach(() => {
  window.location.hash = "";
});

/** Renders the plans with one answer per checkout request. The overview follows `sales`. */
async function openPlans(...answers: (Response | Promise<Response>)[]) {
  const sales = { open: true };
  const sent: Record<string, unknown>[] = [];
  harness.respondWith(async (request) => {
    if (routePath(request).endsWith("/billing/overview"))
      return rpcJson({ salesOpen: sales.open, plans, packs: [] });
    sent.push(sentSchema.parse(await request.json()).json);
    const answer = answers.shift();
    if (answer === undefined) throw new Error("The page sent a checkout request the test did not expect.");
    return answer;
  });
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByRole("button", { name: "Choose Starter (Monthly)" });
  return { sales, sent };
}

const choose = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const locked = () =>
  screen.getAllByRole("button", { name: /Starter|checkout/u }).map((button) => button.ariaDisabled);
const refused = (reason: string) => rpcJson({ status: "refused", reason });

test("one choice locks every buy button until the payment page opens, and a restored page unlocks them", async () => {
  let answer: (response: Response) => void = () => undefined;
  const { sent } = await openPlans(new Promise<Response>((resolve) => (answer = resolve)));
  choose("Choose Starter (Annual)");
  const waiting = await screen.findByRole("button", { name: "Opening secure checkout..." });
  expect(screen.getByRole("status").textContent).toBe("Opening secure checkout...");
  expect(locked()).toEqual(["true", "true"]);
  fireEvent.click(waiting);
  choose("Choose Starter (Monthly)");
  answer(rpcJson({ status: "open", url: `${window.location.origin}/#payment-page` }));
  await waitFor(() => expect(window.location.hash).toBe("#payment-page"));
  expect(locked()).toEqual(["true", "true"]);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ planKey: "starter", intervalMonths: 12 });
  act(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await screen.findByRole("button", { name: "Choose Starter (Annual)" });
  expect(locked()).not.toContain("true");
});

test("a retry repeats the request key, and a refused checkout gets a new one", async () => {
  const open = rpcJson({ status: "open", url: `${window.location.origin}/#payment-page` });
  const { sent } = await openPlans(rpcJson({}, 504), refused("checkout_closed"), open);
  choose("Choose Starter (Monthly)");
  const failure = await screen.findByRole("alert");
  expect(failure.textContent).toBe("We couldn't open the checkout. Try again.");
  expect(document.activeElement?.contains(failure)).toBe(true);
  choose("Retry");
  await screen.findByText("This checkout has closed. Choose the plan again.");
  choose("Choose Starter (Monthly)");
  await waitFor(() => expect(window.location.hash).toBe("#payment-page"));
  const [first, retried, fresh] = sent.map((input) => input["requestKey"]);
  expect(retried).toBe(first);
  expect(fresh).not.toBe(first);
});

test("a refusal says why and reloads what is for sale", async () => {
  const { sales } = await openPlans(refused("not_for_sale"), refused("sales_closed"));
  choose("Choose Starter (Monthly)");
  await screen.findByText("This plan is no longer available. Choose another plan.");
  sales.open = false;
  choose("Choose Starter (Monthly)");
  await waitFor(() => expect(screen.queryByRole("button", { name: /Starter/u })).toBeNull());
  expect(screen.getAllByText("New purchases are paused. Try again later.")).toHaveLength(1);
  expect(screen.getByRole("alert").textContent).toBe("New purchases are paused. Try again later.");
});

test("an expired session signs in again on the way back to billing", async () => {
  await openPlans(rpcJson({ code: "UNAUTHORIZED", message: "Authentication required." }, 401));
  choose("Choose Starter (Monthly)");
  const link = await screen.findByRole("link", { name: "Sign in again" });
  expect(link.getAttribute("href")).toBe("/sign-in#billing");
});
