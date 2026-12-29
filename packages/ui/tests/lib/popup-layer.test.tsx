// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerContent,
  DrawerTitle,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
afterEach(cleanup);

test("keeps a drawer open while a popover inside it is used and closed", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Drawer defaultOpen>
      <DrawerContent>
        <DrawerTitle>Slide settings</DrawerTitle>
        <Popover>
          <PopoverTrigger>Theme</PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>Slide theme</PopoverTitle>
            <button type="button">Lectern Default</button>
          </PopoverContent>
        </Popover>
      </DrawerContent>
    </Drawer>,
  );
  await user.click(await screen.findByRole("button", { name: "Theme" }));
  await user.click(await screen.findByRole("button", { name: "Lectern Default" }));
  expect(screen.getByRole("dialog", { name: "Slide settings" })).not.toBeNull();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Slide theme" })).toBeNull());
  expect(screen.getByRole("dialog", { name: "Slide settings" })).not.toBeNull();
});

test("keeps a drawer open while a dialog inside it is used and closed", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Drawer defaultOpen>
      <DrawerContent>
        <DrawerTitle>Slide settings</DrawerTitle>
        <Dialog>
          <DialogTrigger>Delete slide</DialogTrigger>
          <DialogContent>
            <DialogTitle>Delete this slide?</DialogTitle>
          </DialogContent>
        </Dialog>
      </DrawerContent>
    </Drawer>,
  );
  const trigger = await screen.findByRole("button", { name: "Delete slide" });
  await user.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Delete this slide?" });
  await user.click(within(dialog).getByRole("heading"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Delete this slide?" })).toBeNull());
  expect(screen.getByRole("dialog", { name: "Slide settings" }).contains(trigger)).toBe(true);
});
