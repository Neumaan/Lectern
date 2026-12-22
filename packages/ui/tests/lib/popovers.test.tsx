// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Popover header slots and Tooltip arrow", () => {
  render(
    <div>
      <Popover open>
        <PopoverAnchor>
          <PopoverTrigger>Open popover</PopoverTrigger>
        </PopoverAnchor>
        <PopoverContent align="start" side="bottom" sideOffset={8}>
          <PopoverHeader>
            <PopoverTitle>Settings</PopoverTitle>
            <PopoverDescription>Deck preferences.</PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>Help</TooltipTrigger>
          <TooltipContent side="right">Tip text</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>,
  );
  expect(document.querySelector('[data-slot="popover-anchor"]')).not.toBeNull();
  expect(document.querySelector('[data-slot="popover-title"]')?.textContent).toBe("Settings");
  expect(document.querySelector('[data-slot="popover-description"]')?.textContent).toBe("Deck preferences.");
  expect(document.querySelector('[data-slot="tooltip-arrow"]')).not.toBeNull();
});

test("opens and closes Popover and renders HoverCard preview", async () => {
  const user = userEvent.setup();
  render(
    <div>
      <Popover>
        <PopoverTrigger>Inspector</PopoverTrigger>
        <PopoverContent>
          <PopoverTitle>Grid options</PopoverTitle>
          <PopoverClose>Done</PopoverClose>
        </PopoverContent>
      </Popover>
      <HoverCard open>
        <HoverCardTrigger>Revision badge</HoverCardTrigger>
        <HoverCardContent>Published revision 3</HoverCardContent>
      </HoverCard>
    </div>,
  );
  expect(document.querySelector('[data-slot="hover-card-content"]')?.textContent).toBe("Published revision 3");
  await user.click(screen.getByRole("button", { name: "Inspector" }));
  expect((await screen.findByText("Grid options")).getAttribute("data-slot")).toBe("popover-title");
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.queryByText("Grid options")).toBeNull();
});
