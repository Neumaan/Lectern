// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders composable Menubar items, shortcut, checkbox and radio entries", async () => {
  const user = userEvent.setup();
  render(
    <Menubar>
      <MenubarMenu>
        <MenubarTrigger>File</MenubarTrigger>
        <MenubarContent>
          <MenubarItem variant="destructive">
            Delete
            <MenubarShortcut>Del</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarCheckboxItem checked>Rulers</MenubarCheckboxItem>
          <MenubarRadioGroup value="a">
            <MenubarRadioItem value="a">Grid</MenubarRadioItem>
          </MenubarRadioGroup>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>,
  );

  await user.click(screen.getByRole("menuitem", { name: "File" }));
  const del = await screen.findByRole("menuitem", { name: /Delete/u });
  expect(del.getAttribute("data-variant")).toBe("destructive");
  expect(del.querySelector('[data-slot="menubar-shortcut"]')?.textContent).toBe("Del");
  expect(document.querySelector('[data-slot="menubar-separator"]')?.getAttribute("role")).toBe("separator");
  expect(screen.getByRole("menuitemcheckbox", { name: "Rulers" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("menuitemradio", { name: "Grid" }).getAttribute("aria-checked")).toBe("true");
});
