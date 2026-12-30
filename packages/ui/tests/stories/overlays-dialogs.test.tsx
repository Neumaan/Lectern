// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("opens and closes composed Dialog and Sheet triggers via render prop", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <main>
      <Dialog>
        <DialogTrigger render={<Button>Launch share</Button>} />
        <DialogContent showCloseButton>
          <DialogTitle>Guest permissions</DialogTitle>
          <DialogClose render={<Button variant="outline">Back</Button>} />
        </DialogContent>
      </Dialog>
      <Sheet>
        <SheetTrigger render={<Button variant="outline">Launch inspector</Button>} />
        <SheetContent>
          <SheetTitle>Slide properties</SheetTitle>
          <SheetClose render={<Button variant="outline">Finish</Button>} />
        </SheetContent>
      </Sheet>
    </main>,
  );
  await user.click(screen.getByRole("button", { name: "Launch share" }));
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Guest permissions" })).not.toBeNull());
  await user.click(screen.getByRole("button", { name: "Back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await user.click(screen.getByRole("button", { name: "Launch inspector" }));
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Slide properties" })).not.toBeNull());
  await user.click(screen.getByRole("button", { name: "Finish" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

function InteractiveMenu() {
  const [grid, setGrid] = useState(true);
  const [mode, setMode] = useState("comfortable");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline">Options</Button>} />
      <DropdownMenuContent>
        <DropdownMenuCheckboxItem checked={grid} onCheckedChange={setGrid}>
          Show gridlines
        </DropdownMenuCheckboxItem>
        <DropdownMenuRadioGroup onValueChange={setMode} value={mode}>
          <DropdownMenuRadioItem value="compact">Compact</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="comfortable">Comfortable</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

test("updates controlled DropdownMenu checkbox and radio state", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<InteractiveMenu />);
  await user.click(screen.getByRole("button", { name: "Options" }));
  const checkbox = await screen.findByRole("menuitemcheckbox", { name: "Show gridlines", hidden: true });
  expect(checkbox.getAttribute("aria-checked")).toBe("true");
  await user.click(checkbox);
  expect(checkbox.getAttribute("aria-checked")).toBe("false");
  const compact = screen.getByRole("menuitemradio", { name: "Compact", hidden: true });
  await user.click(compact);
  expect(compact.getAttribute("aria-checked")).toBe("true");
});
