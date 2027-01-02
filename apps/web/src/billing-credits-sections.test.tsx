// @vitest-environment jsdom
import { defaultLocalization, defaultPublicContent } from "@acme/config";
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { CreditsData } from "./billing-credits-sections.tsx";

vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
vi.stubGlobal("__THEME_COOKIE_MAX_AGE_SECONDS__", 600);
vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);

const { BatchesSection, CreditsSummary, HistorySection } = await import("./billing-credits-sections.tsx");

const { copy, uiLabels } = defaultPublicContent;

test("renders empty batch and history states and summary balances", () => {
  const data: CreditsData = {
    available: 1200,
    held: 35,
    checking: [],
    batches: [],
    history: { entries: [] },
  };
  render(
    <>
      <CreditsSummary copy={copy} data={data} localization={defaultLocalization} />
      <BatchesSection batches={[]} copy={copy} localization={defaultLocalization} />
      <HistorySection
        copy={copy}
        hasPrevious={false}
        history={data.history}
        isFetching={false}
        localization={defaultLocalization}
        onNext={() => undefined}
        onPrevious={() => undefined}
        uiLabels={uiLabels}
      />
    </>,
  );
  expect([screen.getByText("1,200").textContent, screen.getByText("35").textContent]).toEqual(["1,200", "35"]);
  expect(screen.getByText(copy.billingCreditsEmptyBatchesMessage).tagName).toBe("OUTPUT");
  expect(screen.getByText(copy.billingCreditsEmptyHistoryMessage).tagName).toBe("OUTPUT");
});

test("formats signed credits and renders reason fallback when no AI action is attached", () => {
  const history: CreditsData["history"] = {
    entries: [
      {
        id: "0199f0c0-0000-7000-8000-000000000001",
        kind: "correction",
        amount: 25,
        at: "2026-12-01T10:00:00.000Z",
        reason: "Billing adjustment",
        batch: { source: "correction", expiresAt: "2027-01-01T10:00:00.000Z" },
      },
      {
        id: "0199f0c0-0000-7000-8000-000000000002",
        kind: "expiry",
        amount: -10,
        at: "2026-12-01T11:00:00.000Z",
        batch: { source: "plan", expiresAt: "2026-12-01T11:00:00.000Z" },
      },
    ],
  };
  render(
    <HistorySection
      copy={copy}
      hasPrevious={false}
      history={history}
      isFetching={false}
      localization={defaultLocalization}
      onNext={() => undefined}
      onPrevious={() => undefined}
      uiLabels={uiLabels}
    />,
  );
  expect(screen.getByText("+25").textContent).toBe("+25");
  expect(screen.getByText("-10").textContent).toBe("-10");
  expect(screen.getByText("Billing adjustment").textContent).toBe("Billing adjustment");
  expect(screen.getByText("—").textContent).toBe("—");
});
