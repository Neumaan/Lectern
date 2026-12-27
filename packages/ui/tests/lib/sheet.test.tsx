// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Sheet left side with header, footer and close button", () => {
  renderWithUiKit(
    <Sheet open>
      <SheetTrigger>Open sheet</SheetTrigger>
      <SheetContent showCloseButton side="left">
        <SheetHeader>
          <SheetTitle>Layers</SheetTitle>
          <SheetDescription>Reorder slides.</SheetDescription>
        </SheetHeader>
        <SheetFooter>Done</SheetFooter>
      </SheetContent>
    </Sheet>,
  );
  const sheet = document.querySelector('[data-slot="sheet-content"]');
  expect(sheet?.getAttribute("data-side")).toBe("left");
  expect(sheet?.className).toContain("left-0 border-r");
  expect(sheet?.querySelector('[data-slot="sheet-close-button"]')?.textContent).toBe("Close");
  expect(sheet?.querySelector('[data-slot="sheet-header"]')?.textContent).toContain("Layers");
  expect(sheet?.querySelector('[data-slot="sheet-footer"]')?.textContent).toBe("Done");
});

test("supports bottom Sheet side and dismisses via SheetClose", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Sheet defaultOpen>
      <SheetContent side="bottom">
        <SheetTitle>Quick panel</SheetTitle>
        <SheetClose>Hide panel</SheetClose>
      </SheetContent>
    </Sheet>,
  );
  const panel = document.querySelector('[data-slot="sheet-content"]');
  expect(panel?.getAttribute("data-side")).toBe("bottom");
  expect(panel?.className).toContain("bottom-0 h-auto border-t");
  const hideBtn = screen.getByRole("button", { name: "Hide panel" });
  expect(hideBtn.getAttribute("data-slot")).toBe("sheet-close");
  await user.click(hideBtn);
  expect(screen.queryByRole("dialog")).toBeNull();
});
