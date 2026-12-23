// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Alert,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  CommandDialog,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Overlays and Feedback catalog primitives through root export", async () => {
  const user = userEvent.setup();
  render(
    <div>
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="destructive">Revoke</Button>} />
        <AlertDialogContent>
          <AlertDialogTitle>Revoke share link?</AlertDialogTitle>
          <AlertDialogClose render={<Button variant="outline">Cancel</Button>} />
        </AlertDialogContent>
      </AlertDialog>
      <CommandDialog
        items={[{ id: "new", label: "New Slides deck", onSelect: () => {} }]}
        label="Quick commands"
        trigger={<Button variant="outline">Commands</Button>}
      />
      <Alert title="Saved revision" variant="success">
        Changes saved under manual publishing.
      </Alert>
    </div>,
  );
  expect(screen.getByRole("status").textContent).toContain("Saved revision");
  const trigger = screen.getByRole("button", { name: "Revoke" });
  await user.click(trigger);
  await waitFor(() => expect(screen.getByRole("alertdialog", { name: "Revoke share link?" })).not.toBeNull());
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(document.activeElement).toBe(trigger);
});
