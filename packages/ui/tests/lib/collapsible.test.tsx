// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("expands and collapses CollapsiblePanel when clicking CollapsibleTrigger", async () => {
  const user = userEvent.setup();
  render(
    <Collapsible>
      <CollapsibleTrigger>Toggle details</CollapsibleTrigger>
      <CollapsiblePanel>Hidden details</CollapsiblePanel>
    </Collapsible>,
  );

  const trigger = screen.getByRole("button", { name: "Toggle details" });
  expect(trigger.getAttribute("data-slot")).toBe("collapsible-trigger");
  expect(trigger.closest('[data-slot="collapsible"]')).not.toBeNull();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");

  await user.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("Hidden details").getAttribute("data-slot")).toBe("collapsible-panel");

  await user.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

test("animates the panel height, reports when it settles and unmounts the closed content", async () => {
  const user = userEvent.setup();
  const settled = vi.fn<(open: boolean) => void>();
  render(
    <Collapsible defaultOpen onOpenChangeComplete={settled}>
      <CollapsibleTrigger>Research</CollapsibleTrigger>
      <CollapsiblePanel>Three sources</CollapsiblePanel>
    </Collapsible>,
  );

  expect(screen.getByText("Three sources").className).toContain("h-(--collapsible-panel-height)");
  await user.click(screen.getByRole("button", { name: "Research" }));
  await waitFor(() => expect(screen.queryByText("Three sources")).toBeNull());
  expect(settled).toHaveBeenLastCalledWith(false);
});

test("keeps closed content for the browser's find in page", () => {
  render(
    <Collapsible>
      <CollapsibleTrigger>Research</CollapsibleTrigger>
      <CollapsiblePanel hiddenUntilFound>Three sources</CollapsiblePanel>
    </Collapsible>,
  );

  expect(screen.getByText("Three sources").getAttribute("hidden")).toBe("until-found");
});
