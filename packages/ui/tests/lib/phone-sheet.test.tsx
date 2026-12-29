// @vitest-environment jsdom
import { cleanup, configure, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, onTestFinished, test } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Select,
} from "../../index.ts";
import {
  installElementAnimate,
  installJsdomObservers,
  installPhoneMedia,
} from "../../../../tests/fakes/jsdom-observers.ts";
import { markedLabels, renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
// jsdom cannot show a popover, so it reports the sheet as hidden.
configure({ defaultHidden: true });
installElementAnimate();
afterEach(cleanup);

test.each([
  ["sheet", "phone"],
  ["popover", "desktop"],
])("opens a menu and a select as a %s on a %s", async (presentation, device) => {
  if (device === "phone") onTestFinished(installPhoneMedia());
  const user = userEvent.setup();
  renderWithUiKit(
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>Deck actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Rename</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Select items={[{ value: "pdf", label: "PDF" }]} label="Export format" />
    </>,
  );
  await user.click(screen.getByRole("button", { name: "Deck actions" }));
  expect((await screen.findByRole("menu")).dataset["presentation"]).toBe(presentation);
  await user.click(screen.getByRole("menuitem", { name: "Rename" }));
  await user.click(screen.getByRole("combobox", { name: "Export format" }));
  expect((await screen.findByRole("listbox")).dataset["presentation"]).toBe(presentation);
});

function DeckMenu() {
  return (
    <DropdownMenu presentation="sheet">
      <DropdownMenuTrigger>Deck actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Rename</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Export</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem>PDF</DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

test("moves through items with the keyboard and returns focus to the trigger on Escape", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<DeckMenu />);
  await user.tab();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Rename" })));
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Export" }));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Deck actions" }));
});

test("goes back one level from a sheet submenu and names the level it leaves", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<DeckMenu />, { labels: markedLabels });
  await user.click(screen.getByRole("button", { name: "Deck actions" }));
  await user.click(await screen.findByRole("menuitem", { name: "Export" }));
  expect(await screen.findByRole("menuitem", { name: "PDF" })).not.toBeNull();
  expect(screen.getByRole("menu", { name: "Export" })).not.toBeNull();

  await user.click(screen.getByRole("menuitem", { name: "back: Back Export" }));
  await waitFor(() => expect(screen.queryByRole("menuitem", { name: "PDF" })).toBeNull());
  expect(screen.getByRole("menuitem", { name: "Rename" })).not.toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Export" }));
});

test("closes only the sheet on Escape inside a dialog", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Share settings</DialogTitle>
        <DeckMenu />
      </DialogContent>
    </Dialog>,
  );
  const trigger = await screen.findByRole("button", { name: "Deck actions" });
  await user.click(trigger);
  await screen.findByRole("menuitem", { name: "Rename" });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(screen.getByRole("dialog", { name: "Share settings" })).not.toBeNull();
  expect(document.activeElement).toBe(trigger);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
