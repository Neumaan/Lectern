// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Dialog with header, footer and optional close button", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Dialog>
      <DialogTrigger>Open modal</DialogTrigger>
      <DialogContent showCloseButton>
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
          <DialogDescription>Control access.</DialogDescription>
        </DialogHeader>
        <DialogFooter>Footer actions</DialogFooter>
      </DialogContent>
    </Dialog>,
  );
  await user.click(screen.getByRole("button", { name: "Open modal" }));
  const dialog = await screen.findByRole("dialog", { name: "Share" });
  expect(dialog.querySelector('[data-slot="dialog-header"]')?.textContent).toContain("Share");
  expect(dialog.querySelector('[data-slot="dialog-footer"]')?.textContent).toBe("Footer actions");
  const close = within(dialog).getByRole("button", { name: "Close" });
  expect(close.getAttribute("data-slot")).toBe("dialog-close-button");
  await user.click(close);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("closes Dialog via DialogClose without rendering corner close icon by default", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Export PDF</DialogTitle>
        <DialogClose>Dismiss</DialogClose>
      </DialogContent>
    </Dialog>,
  );
  expect(document.querySelector('[data-slot="dialog-close-button"]')).toBeNull();
  const dismiss = screen.getByRole("button", { name: "Dismiss" });
  expect(dismiss.getAttribute("data-slot")).toBe("dialog-close");
  await user.click(dismiss);
  expect(screen.queryByRole("dialog")).toBeNull();
});
