// @vitest-environment jsdom
import { cleanup, configure, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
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
import { renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
// jsdom cannot show a popover, so it reports open menus as hidden.
configure({ defaultHidden: true });
afterEach(cleanup);

test("renders DropdownMenu composable items with variants", () => {
  renderWithUiKit(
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
  renderWithUiKit(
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
  expect(subTrigger.textContent).toBe("Align");
});

test("toggles checkbox items that have no value one at a time", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger>View</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuCheckboxItem>Grid</DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem>Rulers</DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  await user.click(screen.getByRole("menuitemcheckbox", { name: "Grid" }));
  expect(screen.getByRole("menuitemcheckbox", { name: "Grid" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("menuitemcheckbox", { name: "Rulers" }).getAttribute("aria-checked")).toBe("false");
});

test("keeps the menu open with a busy row until the chosen action finishes", async () => {
  const user = userEvent.setup();
  const action = Promise.withResolvers<string>();
  const duplicate = vi.fn<() => Promise<string>>(() => action.promise);
  renderWithUiKit(
    <DropdownMenu>
      <DropdownMenuTrigger>Deck actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={duplicate}>Duplicate</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  await user.click(screen.getByRole("button", { name: "Deck actions" }));
  const row = await screen.findByRole("menuitem", { name: "Duplicate" });
  expect(row.querySelector("svg")).toBeNull();
  await user.click(row);
  await user.click(row);
  expect(duplicate).toHaveBeenCalledTimes(1);
  expect(row.getAttribute("aria-busy")).toBe("true");
  expect(row.querySelector("svg")).not.toBeNull();

  action.resolve("Quarterly review copy");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
});
