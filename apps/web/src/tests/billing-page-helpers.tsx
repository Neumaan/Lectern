import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { expect } from "vitest";
import { z } from "zod";
import { routePath, rpcJson } from "./page-helpers.ts";

const billingActionBodySchema = z.object({ json: z.record(z.string(), z.unknown()) });

const billingBeforeCursorSchema = z.object({
  json: z.object({ before: z.string().optional(), limit: z.number().optional() }).optional(),
});

export const smallCreditPack = {
  key: "small",
  label: "100 credits",
  credits: 100,
  usdCents: 600,
  taxIncluded: false,
  validDays: 365,
  forSale: true,
};

export function makeStarterSubscription(overrides: Record<string, unknown> = {}) {
  return {
    state: "active",
    paidAccess: true,
    planKey: "starter",
    intervalMonths: 1,
    monthlyCredits: 300,
    renewalStatus: "ok",
    keptActions: ["view", "delete", "revoke"],
    ...overrides,
  };
}

type RespondWithFn = (handler: (request: Request) => Response | Promise<Response>) => void;

export function createBillingActionResponder(options: {
  respondWith: RespondWithFn;
  getOverview: () => Record<string, unknown>;
  answers: (Response | Promise<Response>)[];
  unexpectedMessage: string;
}) {
  const sent: Record<string, unknown>[] = [];
  options.respondWith(async (request) => {
    if (routePath(request).endsWith("/billing/overview")) {
      return rpcJson(options.getOverview());
    }
    sent.push(billingActionBodySchema.parse(await request.json()).json);
    const answer = options.answers.shift();
    if (answer === undefined) throw new Error(options.unexpectedMessage);
    return answer;
  });
  return sent;
}

export function createCursorPaginationResponder(options: {
  respondWith: RespondWithFn;
  firstPage: unknown;
  secondPage: unknown;
  overview?: unknown;
}) {
  const cursors: Array<string | undefined> = [];
  options.respondWith(async (request) => {
    if (options.overview !== undefined && request.url.endsWith("/billing/overview")) {
      return rpcJson(options.overview);
    }
    const before = billingBeforeCursorSchema.parse(await request.json()).json?.before;
    cursors.push(before);
    return rpcJson(before === undefined ? options.firstPage : options.secondPage);
  });
  return cursors;
}

export function dispatchPageShow() {
  act(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
}

export function expectRetryReusesKeyThenRefreshes(sent: Record<string, unknown>[]) {
  const [first, retried, fresh] = sent.map((input) => input["requestKey"]);
  expect(retried).toBe(first);
  expect(fresh).not.toBe(first);
}

export async function expectExpiredSessionBillingLink(Page: ComponentType, respondWith: RespondWithFn) {
  respondWith(() => rpcJson({ code: "UNAUTHORIZED", message: "Authentication required." }, 401));
  render(<Page />);
  const link = await screen.findByRole("link", { name: "Sign in again" });
  expect(link.getAttribute("href")).toBe("/sign-in#billing");
}

export async function expectRetryableLoadAndEmpty(options: {
  Page: ComponentType;
  respondWith: RespondWithFn;
  makeHandler: (shouldSucceed: () => boolean) => (request: Request) => Response;
  errorText: string;
  emptyText: string;
}) {
  let retry = false;
  options.respondWith(options.makeHandler(() => retry));
  render(<options.Page />);
  expect(screen.getByRole("status").textContent).toBe("Loading");
  expect((await screen.findByRole("alert")).textContent).toContain(options.errorText);
  retry = true;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  const empty = await screen.findByText(options.emptyText);
  expect(empty.tagName).toBe("OUTPUT");
  expect(screen.queryByRole("alert")).toBeNull();
}

export function expectColumnHeaderScopes(table: HTMLElement, count: number) {
  const scopes = within(table)
    .getAllByRole("columnheader")
    .map((th) => th.getAttribute("scope"));
  expect(scopes).toEqual(Array.from({ length: count }, () => "col"));
}
