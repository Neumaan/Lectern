// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { TriangleAlert } from "lucide-react";
import { afterEach, expect, test } from "vitest";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders AlertDialog sm size with media, action and cancel slots", () => {
  render(
    <AlertDialog open>
      <AlertDialogTrigger>Delete</AlertDialogTrigger>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogMedia>
            <TriangleAlert aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>Delete slide?</AlertDialogTitle>
          <AlertDialogDescription>Cannot be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>,
  );
  const alert = document.querySelector('[data-slot="alert-dialog-content"]');
  expect(alert?.getAttribute("data-size")).toBe("sm");
  expect(alert?.className).toContain("max-w-xs");
  expect(alert?.querySelector('[data-slot="alert-dialog-media"] svg')).not.toBeNull();
  expect(screen.getByRole("button", { name: "Keep" }).getAttribute("data-slot")).toBe("alert-dialog-cancel");
  expect(screen.getByRole("button", { name: "Delete" }).getAttribute("data-slot")).toBe("alert-dialog-action");
});

test("invokes action handler and closes AlertDialog on confirm click", async () => {
  const user = userEvent.setup();
  let confirmed = 0;
  render(
    <AlertDialog defaultOpen>
      <AlertDialogContent>
        <AlertDialogTitle>Reset theme?</AlertDialogTitle>
        <AlertDialogFooter>
          <AlertDialogCancel>Abort</AlertDialogCancel>
          <AlertDialogAction onClick={() => (confirmed += 1)}>Confirm reset</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>,
  );
  expect(document.querySelector('[data-slot="alert-dialog-content"]')?.getAttribute("data-size")).toBe("default");
  await user.click(screen.getByRole("button", { name: "Confirm reset" }));
  expect(confirmed).toBe(1);
  expect(screen.queryByRole("alertdialog")).toBeNull();
});
