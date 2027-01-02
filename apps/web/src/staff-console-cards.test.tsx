// @vitest-environment jsdom
import { billingCatalogFor, defaultProductSettings, defaultPublicContent, formatCopy } from "@acme/config";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { PublishCard, RollbackCard } from "./staff-console-cards.tsx";
import { twoVersionHistory } from "./tests/staff-fixtures.ts";

const { copy, uiLabels } = defaultPublicContent;

afterEach(cleanup);

const textCallback = () => vi.fn<(value: string) => void>();
const submitCallback = () => vi.fn((event: { preventDefault: () => void }) => event.preventDefault());

function publishCallbacks() {
  return {
    onDraftChange: textCallback(),
    onReasonChange: textCallback(),
    onReview: vi.fn<() => void>(),
    onSubmit: submitCallback(),
  };
}

function rollbackCallbacks() {
  return {
    onVersionChange: textCallback(),
    onActiveVersionChange: textCallback(),
    onReasonChange: textCallback(),
    onSubmit: submitCallback(),
  };
}

function publishProps(
  overrides: Partial<ComponentProps<typeof PublishCard>> = {},
): ComponentProps<typeof PublishCard> {
  return {
    copy,
    uiLabels,
    draft: "{}",
    publishReason: "",
    publishKey: "card-pub-key",
    publishEnabled: true,
    busy: undefined,
    review: undefined,
    reviewAgain: false,
    ...publishCallbacks(),
    ...overrides,
  };
}

function rollbackProps(
  overrides: Partial<ComponentProps<typeof RollbackCard>> = {},
): ComponentProps<typeof RollbackCard> {
  return {
    copy,
    history: twoVersionHistory(2),
    selectedVersion: "1",
    enteredActiveVersion: "",
    rollbackReason: "",
    rollbackKey: "card-rb-key",
    busy: undefined,
    validVersions: true,
    ...rollbackCallbacks(),
    ...overrides,
  };
}

function buttonDisabled(name: string) {
  return screen.getByRole("button", { name }).hasAttribute("disabled");
}

test("publish card reports edits, review clicks, and submissions to its callbacks", () => {
  const props = publishCallbacks();
  render(<PublishCard {...publishProps(props)} />);
  fireEvent.change(screen.getByLabelText(copy.staffConsoleDraftLabel), { target: { value: '{"a":1}' } });
  fireEvent.change(screen.getByLabelText(copy.staffConsoleReasonLabel), { target: { value: "Card reason" } });
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleReviewAction }));
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsolePublishSubmitAction }));
  expect(props.onDraftChange.mock.calls).toEqual([['{"a":1}']]);
  expect(props.onReasonChange.mock.calls).toEqual([["Card reason"]]);
  expect([props.onReview.mock.calls.length, props.onSubmit.mock.calls.length]).toEqual([1, 1]);
  expect(screen.getByText(`${copy.staffConsoleIdempotencyKeyLabel}: card-pub-key`).tagName).toBe("P");
});

test("publish card disables every control while busy and labels the running action", () => {
  render(<PublishCard {...publishProps({ busy: "publish" })} />);
  expect(screen.getByLabelText(copy.staffConsoleDraftLabel).hasAttribute("disabled")).toBe(true);
  expect(screen.getByLabelText(copy.staffConsoleReasonLabel).hasAttribute("disabled")).toBe(true);
  expect(buttonDisabled(copy.staffConsoleReviewAction)).toBe(true);
  expect(buttonDisabled(copy.staffConsolePublishingLabel)).toBe(true);
  cleanup();
  render(<PublishCard {...publishProps({ busy: "review", publishEnabled: false })} />);
  expect(buttonDisabled(copy.staffConsoleReviewingLabel)).toBe(true);
  expect(buttonDisabled(copy.staffConsolePublishSubmitAction)).toBe(true);
});

test("publish card keeps publish disabled until enabled and summarizes a review without changes", () => {
  const review = {
    activeVersion: 4,
    currentSettings: defaultProductSettings,
    candidate: defaultProductSettings,
    changedFields: [],
  };
  render(<PublishCard {...publishProps({ publishEnabled: false, review })} />);
  expect(buttonDisabled(copy.staffConsolePublishSubmitAction)).toBe(true);
  expect(buttonDisabled(copy.staffConsoleReviewAction)).toBe(false);
  expect(screen.getByText(`${copy.staffConsoleActiveVersionLabel}: v4`).textContent).toBe(
    `${copy.staffConsoleActiveVersionLabel}: v4`,
  );
  expect(screen.getByText(copy.staffConsoleNoChangesMessage).textContent).toBe(copy.staffConsoleNoChangesMessage);
  expect(screen.queryByText(copy.staffConsoleChangedFieldsLabel)).toBeNull();
});

test("publish card lists the offers the API reports as not for sale and decides none itself", () => {
  const review = {
    activeVersion: 4,
    currentSettings: null,
    candidate: { ...defaultProductSettings, billing: billingCatalogFor() },
    changedFields: ["billing"],
  };
  const notForSale = [{ label: "Starter", intervalMonths: 12 }, { label: "100 credits" }];
  render(<PublishCard {...publishProps({ review: { ...review, notForSale } })} />);
  const months = formatCopy(copy.staffConsolePlanInterval, { plan: "Starter", months: 12 });
  expect(screen.getByText(`${months}, 100 credits`).textContent).toBe(`${months}, 100 credits`);
  cleanup();
  render(<PublishCard {...publishProps({ review })} />);
  expect(screen.queryByText(copy.staffConsoleNotForSale)).toBeNull();
});

test("previews the reviewed artwork, motion and billing interval before publishing", () => {
  const candidate = {
    ...defaultProductSettings,
    marketing: {
      artwork: { src: "https://site.example.test/deck.webp", alt: "Deck cover" },
      motionPreset: "still" as const,
      defaultBillingInterval: "annual" as const,
    },
  };
  render(
    <PublishCard
      {...publishProps({
        review: {
          activeVersion: 4,
          currentSettings: defaultProductSettings,
          candidate,
          changedFields: ["marketing"],
        },
      })}
    />,
  );
  expect([
    screen.getByRole("img", { name: "Deck cover" }).getAttribute("src"),
    screen.getByText(uiLabels.staffConsoleMotionStillLabel, { exact: true }).textContent,
    screen.getByText(uiLabels.staffConsoleIntervalAnnualLabel, { exact: true }).textContent,
  ]).toEqual([
    "https://site.example.test/deck.webp",
    uiLabels.staffConsoleMotionStillLabel,
    uiLabels.staffConsoleIntervalAnnualLabel,
  ]);
});

test("rollback card lists retained versions, marks the active one, and reports selections", () => {
  const props = rollbackCallbacks();
  render(<RollbackCard {...rollbackProps(props)} />);
  const select = screen.getByLabelText(copy.staffConsoleRollbackVersionLabel);
  expect(Array.from(select.querySelectorAll("option"), (option) => [option.value, option.textContent])).toEqual([
    ["2", `v2 (${copy.staffConsoleActiveBadge})`],
    ["1", "v1"],
  ]);
  fireEvent.change(select, { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText(copy.staffConsoleReasonLabel), { target: { value: "Back out" } });
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleRollbackSubmitAction }));
  expect([props.onVersionChange.mock.calls, props.onReasonChange.mock.calls]).toEqual([[["2"]], [["Back out"]]]);
  expect(props.onSubmit.mock.calls.length).toBe(1);
  expect(screen.queryByLabelText(copy.staffConsoleActiveVersionLabel)).toBeNull();
});

test("rollback card without history asks for both version numbers", () => {
  const props = rollbackCallbacks();
  render(
    <RollbackCard
      {...rollbackProps({ ...props, history: undefined, selectedVersion: "", validVersions: false })}
    />,
  );
  const active = screen.getByLabelText(copy.staffConsoleActiveVersionLabel);
  const source = screen.getByLabelText(copy.staffConsoleRollbackVersionLabel);
  expect([active.getAttribute("type"), active.getAttribute("min"), source.getAttribute("type")]).toEqual([
    "number",
    "1",
    "number",
  ]);
  fireEvent.change(active, { target: { value: "6" } });
  fireEvent.change(source, { target: { value: "3" } });
  expect([props.onActiveVersionChange.mock.calls, props.onVersionChange.mock.calls]).toEqual([[["6"]], [["3"]]]);
  expect(buttonDisabled(copy.staffConsoleRollbackSubmitAction)).toBe(true);
});

test("rollback card disables its fields and relabels submit while rolling back", () => {
  render(<RollbackCard {...rollbackProps({ busy: "rollback" })} />);
  expect(screen.getByLabelText(copy.staffConsoleRollbackVersionLabel).hasAttribute("disabled")).toBe(true);
  expect(screen.getByLabelText(copy.staffConsoleReasonLabel).hasAttribute("disabled")).toBe(true);
  expect(buttonDisabled(copy.staffConsoleRollingBackLabel)).toBe(true);
  expect(screen.getByText(`${copy.staffConsoleIdempotencyKeyLabel}: card-rb-key`).tagName).toBe("P");
});
