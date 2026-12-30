// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("toggles Accordion panel open and closed with chevron indicator", async () => {
  const user = userEvent.setup();
  render(
    <Accordion>
      <AccordionItem value="faq-1">
        <AccordionHeader>
          <AccordionTrigger>Question</AccordionTrigger>
        </AccordionHeader>
        <AccordionPanel>Answer text</AccordionPanel>
      </AccordionItem>
    </Accordion>,
  );

  const trigger = screen.getByRole("button", { name: "Question" });
  expect(trigger.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(trigger.closest('[data-slot="accordion-item"]')?.className).toContain("border-b");
  expect(trigger.closest('[data-slot="accordion-header"]')?.tagName).toBe("H3");

  await user.click(trigger);
  expect(trigger.hasAttribute("data-panel-open")).toBe(true);
  const panel = screen.getByRole("region", { name: "Question" });
  expect(panel.getAttribute("data-slot")).toBe("accordion-panel");
  // Space on the panel itself would not shrink with its height, so the content jumps.
  expect(panel.className).not.toContain("pb-3");
  expect(screen.getByText("Answer text").className).toBe("pb-3");
  expect(panel.className).toContain("h-(--accordion-panel-height)");

  await user.click(trigger);
  expect(trigger.hasAttribute("data-panel-open")).toBe(false);
});
