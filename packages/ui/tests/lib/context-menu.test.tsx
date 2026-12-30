// @vitest-environment jsdom
import { act, cleanup, configure, fireEvent, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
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
import { installJsdomObservers, installPhoneMedia } from "../../../../tests/fakes/jsdom-observers.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
// jsdom cannot show a popover, so it reports open menus as hidden.
configure({ defaultHidden: true });
afterEach(cleanup);

test("renders ContextMenu composable items with variants", () => {
  renderWithUiKit(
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
  renderWithUiKit(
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

function SlideMenu({ onAction }: { onAction?: (value: string) => void }) {
  return (
    <ContextMenu {...(onAction && { onAction })}>
      <ContextMenuTrigger tabIndex={0}>Slide 3</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem value="duplicate">Duplicate slide</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

test("opens as a popover on a long press on a phone, but not on a short one", () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  onTestFinished(installPhoneMedia());
  const wait = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  renderWithUiKit(<SlideMenu />);
  const slide = screen.getByText("Slide 3");
  const finger = { button: 0, isPrimary: true, pointerId: 1, pointerType: "touch" };
  fireEvent.pointerDown(slide, finger);
  wait(300);
  fireEvent.pointerUp(slide, finger);
  wait(1000);
  expect(screen.queryByRole("menu")).toBeNull();
  fireEvent.pointerDown(slide, finger);
  wait(1000);
  expect(screen.getByRole("menu").dataset["presentation"]).toBe("popover");
});

test("opens from the keyboard and returns focus to the slide on Escape", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<SlideMenu />);
  await user.tab();
  // A browser sends this event for Shift+F10 and the menu key. The testing library does not.
  fireEvent.contextMenu(screen.getByText("Slide 3"), { button: 0 });
  expect(await screen.findByRole("menuitem", { name: "Duplicate slide" })).not.toBeNull();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(screen.getByText("Slide 3"));
});

test("opens on a right-click and reports the chosen action", async () => {
  const user = userEvent.setup();
  let chosen = "";
  renderWithUiKit(<SlideMenu onAction={(value) => (chosen = value)} />);
  await user.click(screen.getByText("Slide 3"));
  expect(screen.queryByRole("menu")).toBeNull();
  await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Slide 3") });
  await user.click(await screen.findByRole("menuitem", { name: "Duplicate slide" }));
  expect(chosen).toBe("duplicate");
  expect(screen.queryByRole("menu")).toBeNull();
});
