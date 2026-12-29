// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders DropdownMenu composable items with variants", () => {
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Edit</DropdownMenuLabel>
          <DropdownMenuItem inset variant="destructive">
            Remove
            <DropdownMenuShortcut>Del</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem checked>Grid</DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value="a">
          <DropdownMenuRadioItem value="a">Alpha</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  const remove = screen.getByRole("menuitem", { name: /Remove/u });
  expect(remove.getAttribute("data-variant")).toBe("destructive");
  expect(remove.className).toContain("ps-8");
  expect(remove.querySelector('[data-slot="dropdown-menu-shortcut"]')?.textContent).toBe("Del");
  expect(screen.getByRole("menuitemcheckbox", { name: "Grid" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("menuitemradio", { name: "Alpha" }).getAttribute("aria-checked")).toBe("true");
});

test("renders DropdownMenu submenu trigger with inset and opens sub content", async () => {
  const user = userEvent.setup();
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Format</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger inset>Align</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem>Center</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  const subTrigger = screen.getByRole("menuitem", { name: "Align" });
  expect(subTrigger.getAttribute("data-slot")).toBe("dropdown-menu-sub-trigger");
  expect(subTrigger.querySelector("svg")?.classList.contains("rtl:-scale-x-100")).toBe(true);
  expect(subTrigger.getAttribute("data-inset")).toBe("");
  await user.hover(subTrigger);
  const center = await screen.findByRole("menuitem", { name: "Center" });
  expect(center.getAttribute("data-slot")).toBe("dropdown-menu-item");
  expect(document.querySelector('[data-slot="dropdown-menu-sub-content"]')).not.toBeNull();
});
