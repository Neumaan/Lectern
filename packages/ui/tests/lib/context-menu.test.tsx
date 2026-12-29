// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders ContextMenu composable items with variants", () => {
  render(
    <ContextMenu open>
      <ContextMenuTrigger>Canvas</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuGroup>
          <ContextMenuLabel>Node</ContextMenuLabel>
          <ContextMenuItem variant="destructive">
            Cut
            <ContextMenuShortcut>Ctrl+X</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuCheckboxItem checked>Snap</ContextMenuCheckboxItem>
        </ContextMenuGroup>
        <ContextMenuSeparator />
        <ContextMenuRadioGroup value="b">
          <ContextMenuRadioItem value="b">Beta</ContextMenuRadioItem>
        </ContextMenuRadioGroup>
      </ContextMenuContent>
    </ContextMenu>,
  );
  expect(document.querySelector('[data-slot="context-menu-separator"]')).not.toBeNull();
  expect(screen.getByRole("menuitem", { name: /Cut/u }).getAttribute("data-variant")).toBe("destructive");
  expect(screen.getByRole("menuitemcheckbox", { name: "Snap" }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("menuitemradio", { name: "Beta" }).getAttribute("aria-checked")).toBe("true");
});

test("toggles ContextMenuCheckboxItem and opens submenu via keyboard/hover", async () => {
  const user = userEvent.setup();
  let toggled = false;
  render(
    <ContextMenu defaultOpen>
      <ContextMenuTrigger>Slide area</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuCheckboxItem checked={false} onCheckedChange={(next) => (toggled = next)}>
          Lock position
        </ContextMenuCheckboxItem>
        <ContextMenuSub defaultOpen>
          <ContextMenuSubTrigger inset>Arrange</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuItem>Bring forward</ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>,
  );
  const arrange = screen.getByRole("menuitem", { name: "Arrange" });
  expect(arrange.querySelector("svg")?.classList.contains("rtl:-scale-x-100")).toBe(true);
  expect(arrange.getAttribute("data-inset")).toBe("");
  expect(screen.getByRole("menuitem", { name: "Bring forward" }).textContent).toBe("Bring forward");
  await user.click(screen.getByRole("menuitemcheckbox", { name: "Lock position" }));
  expect(toggled).toBe(true);
});
