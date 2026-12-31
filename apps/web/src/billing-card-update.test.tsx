// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { routePath, rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-page.tsx")).BillingPage);
const sentSchema = z.object({ json: z.record(z.string(), z.unknown()) });

const graceSubscription = {
  state: "grace",
  planKey: "starter",
  intervalMonths: 1,
  monthlyCredits: 300,
  renewalStatus: "failed",
  periodEnd: "2027-02-10T09:00:00.000Z",
  graceEndsAt: "2027-02-17T09:00:00.000Z",
  keptActions: ["view", "delete", "revoke"],
};

afterEach(() => {
  window.location.hash = "";
});

async function openBilling(subscription: Record<string, unknown>, ...answers: (Response | Promise<Response>)[]) {
  const sent: Record<string, unknown>[] = [];
  harness.respondWith(async (request) => {
    if (routePath(request).endsWith("/billing/overview")) {
      return rpcJson({ salesOpen: false, plans: [], packs: [], subscription });
    }
    sent.push(sentSchema.parse(await request.json()).json);
    const answer = answers.shift();
    if (answer === undefined) throw new Error("Unexpected card update request.");
    return answer;
  });
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByText(/Payment problem|Paid access has ended/u);
  return { sent };
}

test("opens Dodo's hosted card update page without collecting card details and unlocks on return", async () => {
  let resolveAnswer: (response: Response) => void = () => undefined;
  const { sent } = await openBilling(
    graceSubscription,
    new Promise<Response>((resolve) => (resolveAnswer = resolve)),
  );
  expect(screen.queryAllByRole("textbox")).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Update payment card" }));
  const waiting = await screen.findByRole("button", { name: "Opening card update page..." });
  expect(waiting.ariaDisabled).toBe("true");
  expect(screen.getAllByRole("status").map((el) => el.textContent)).toContain("Opening card update page...");

  resolveAnswer(rpcJson({ status: "open", url: `${window.location.origin}/#dodo-card-page` }));
  await waitFor(() => expect(window.location.hash).toBe("#dodo-card-page"));
  expect(sent).toHaveLength(1);
  expect(Object.keys(sent[0] ?? {})).toEqual(["requestKey"]);

  act(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await screen.findByRole("button", { name: "Update payment card" });
});

test("offers another try after a failed or refused card update, repeating the key on retry", async () => {
  const { sent } = await openBilling(
    graceSubscription,
    rpcJson({}, 504),
    rpcJson({ status: "refused", reason: "unavailable" }),
    rpcJson({ status: "open", url: `${window.location.origin}/#dodo-card-page` }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Update payment card" }));
  await screen.findByText("We couldn't open the card update page. Try again.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("We couldn't update your card right now. Try again later.");
  fireEvent.click(screen.getByRole("button", { name: "Update payment card" }));
  await waitFor(() => expect(window.location.hash).toBe("#dodo-card-page"));

  const [first, retried, fresh] = sent.map((input) => input["requestKey"]);
  expect(retried).toBe(first);
  expect(fresh).not.toBe(first);
});

test("does not show the card update button after paid access has ended", async () => {
  await openBilling({ ...graceSubscription, state: "ended", renewalStatus: "cancelled" });
  expect(screen.queryByRole("button", { name: "Update payment card" })).toBeNull();
});
