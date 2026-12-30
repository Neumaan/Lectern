// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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

test("renders shared menu item variants, inset spacing and shortcut slot through Menubar", async () => {
  const user = userEvent.setup();
  render(
    <Menubar>
      <MenubarMenu>
        <MenubarTrigger>File</MenubarTrigger>
        <MenubarContent>
          <MenubarItem>Rename</MenubarItem>
          <MenubarItem inset variant="destructive">
            Archive
            <MenubarShortcut>Ctrl+A</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
        </MenubarContent>
      </MenubarMenu>
    </Menubar>,
  );
  await user.click(screen.getByRole("menuitem", { name: "File" }));
  const rename = await screen.findByRole("menuitem", { name: "Rename" });
  expect(rename.getAttribute("data-variant")).toBe("default");
  expect(rename.getAttribute("data-inset")).toBeNull();
  const archive = screen.getByRole("menuitem", { name: /Archive/u });
  expect(archive.getAttribute("data-variant")).toBe("destructive");
  expect(archive.getAttribute("data-inset")).toBe("");
  expect(archive.className).toContain("ps-8");
  expect(archive.querySelector('[data-slot="menubar-shortcut"]')?.textContent).toBe("Ctrl+A");
  expect(document.querySelector('[data-slot="menubar-separator"]')).not.toBeNull();
});

test("renders shared menu checkbox and radio indicators through Menubar", () => {
  render(
    <Menubar>
      <MenubarMenu open>
        <MenubarTrigger>View</MenubarTrigger>
        <MenubarContent>
          <MenubarCheckboxItem checked>Rulers</MenubarCheckboxItem>
          <MenubarRadioGroup value="fit">
            <MenubarRadioItem value="fit">Fit screen</MenubarRadioItem>
            <MenubarRadioItem value="full">Actual size</MenubarRadioItem>
          </MenubarRadioGroup>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>,
  );
  const rulers = screen.getByRole("menuitemcheckbox", { name: "Rulers" });
  expect(rulers.getAttribute("data-slot")).toBe("menubar-checkbox-item");
  expect(rulers.getAttribute("aria-checked")).toBe("true");
  expect(rulers.querySelector("svg")).not.toBeNull();
  const fit = screen.getByRole("menuitemradio", { name: "Fit screen" });
  expect(fit.getAttribute("data-slot")).toBe("menubar-radio-item");
  expect(fit.getAttribute("aria-checked")).toBe("true");
  expect([rulers, fit].map((row) => row.classList.contains("pointer-coarse:min-h-11"))).toEqual([true, true]);
  expect(screen.getByRole("menuitemradio", { name: "Actual size" }).getAttribute("aria-checked")).toBe("false");
});

test("renders shared overlay header and footer layout classes via Dialog", () => {
  render(
    <Dialog open>
      <DialogContent>
        <DialogHeader className="custom-head">
          <DialogTitle>Preferences</DialogTitle>
        </DialogHeader>
        <DialogFooter className="custom-foot">Save changes</DialogFooter>
      </DialogContent>
    </Dialog>,
  );
  const header = document.querySelector('[data-slot="dialog-header"]');
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect(header?.className).toContain("flex flex-col gap-1.5");
  expect(header?.className).toContain("custom-head");
  expect(footer?.className).toContain("flex flex-col-reverse gap-2");
  expect(footer?.className).toContain("custom-foot");
});
