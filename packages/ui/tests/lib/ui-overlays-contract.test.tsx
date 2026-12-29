// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogTrigger,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SheetContent,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
afterEach(cleanup);

const surfaceClass = "rounded-lg border border-border bg-popover text-popover-foreground shadow-md";
const expectedItemClass =
  "flex cursor-default select-none items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground";
const sheetBase = "fixed z-(--z-modal) max-w-full border-border bg-popover p-6 text-popover-foreground shadow-lg";

test("renders Dialog, AlertDialog and Drawer content classes", () => {
  render(
    <div>
      <Dialog open>
        <DialogTrigger>Dialog trigger</DialogTrigger>
        <DialogContent>
          <DialogTitle>Dialog title</DialogTitle>
        </DialogContent>
      </Dialog>
      <AlertDialog open>
        <AlertDialogTrigger>Alert trigger</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Alert title</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>
      <Drawer open>
        <DrawerTrigger>Drawer trigger</DrawerTrigger>
        <DrawerContent>
          <DrawerTitle>Drawer title</DrawerTitle>
        </DrawerContent>
      </Drawer>
    </div>,
  );
  expect(document.querySelector('[data-slot="dialog-content"]')?.className).toBe(
    `w-full max-w-md p-6 ${surfaceClass}`,
  );
  expect(document.querySelector('[data-slot="alert-dialog-content"]')?.className).toBe(
    `w-full max-w-md p-6 ${surfaceClass}`,
  );
  expect(document.querySelector('[data-slot="drawer-content"]')?.className).toBe(
    "w-full max-w-2xl rounded-t-lg border border-border bg-popover p-6 text-popover-foreground shadow-lg",
  );
});

test("renders Sheet start and end sides with shared overlay scrim backdrops", () => {
  render(
    <div>
      <Dialog open>
        <SheetContent side="start">
          <DialogTitle>Start sheet</DialogTitle>
        </SheetContent>
      </Dialog>
      <Dialog open>
        <SheetContent>
          <DialogTitle>End sheet</DialogTitle>
        </SheetContent>
      </Dialog>
    </div>,
  );
  const sheets = document.querySelectorAll('[data-slot="sheet-content"]');
  expect(sheets[0]?.className).toBe(`${sheetBase} inset-y-0 w-80 start-0 border-e`);
  expect(sheets[1]?.className).toBe(`${sheetBase} inset-y-0 w-80 end-0 border-s`);
  const backdrops = document.querySelectorAll(".bg-overlay-scrim");
  expect(backdrops).toHaveLength(2);
  for (const backdrop of backdrops) {
    expect(backdrop.className).toBe("fixed inset-0 z-(--z-modal) bg-overlay-scrim");
  }
});

test("renders DropdownMenu and ContextMenu popup and item classes", () => {
  renderWithUiKit(
    <div>
      <DropdownMenu open>
        <DropdownMenuTrigger>Menu trigger</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Duplicate</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ContextMenu open>
        <ContextMenuTrigger>Context trigger</ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem>Inspect</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </div>,
  );
  expect(document.querySelector('[data-slot="dropdown-menu-content"]')?.className).toBe(
    `min-w-44 p-1 ${surfaceClass} max-h-(--available-height) outline-none`,
  );
  expect(document.querySelector('[data-slot="context-menu-content"]')?.className).toBe(
    `min-w-44 p-1 ${surfaceClass} max-h-(--available-height) outline-none`,
  );
  expect(screen.getByText("Duplicate").className).toBe(expectedItemClass);
  expect(screen.getByText("Inspect").className).toBe(expectedItemClass);
});

test("renders Popover, HoverCard and Tooltip content classes", () => {
  render(
    <div>
      <Popover open>
        <PopoverTrigger>Popover trigger</PopoverTrigger>
        <PopoverContent>Quick settings</PopoverContent>
      </Popover>
      <HoverCard open>
        <HoverCardTrigger>Hover trigger</HoverCardTrigger>
        <HoverCardContent>Hover preview</HoverCardContent>
      </HoverCard>
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>Tooltip trigger</TooltipTrigger>
          <TooltipContent>Shortcut Ctrl+K</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>,
  );
  expect(document.querySelector('[data-slot="popover-content"]')?.className).toBe(`w-72 p-4 ${surfaceClass}`);
  expect(document.querySelector('[data-slot="hover-card-content"]')?.className).toBe(`w-64 p-3 ${surfaceClass}`);
  expect(document.querySelector('[data-slot="tooltip-content"]')?.className).toBe(
    "rounded-sm bg-primary px-2.5 py-1 text-xs text-primary-foreground shadow-sm",
  );
  expect(screen.getByText("Quick settings").textContent).toBe("Quick settings");
  expect(screen.getByText("Hover preview").textContent).toBe("Hover preview");
  expect(screen.getByText("Shortcut Ctrl+K").textContent).toBe("Shortcut Ctrl+K");
});
