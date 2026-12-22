// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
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
