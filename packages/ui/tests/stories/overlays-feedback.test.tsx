// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  Button,
  CommandEmpty,
  CommandEntry,
  CommandGroup,
  CommandInput,
  CommandList,
  CommandRoot,
  CommandSeparator,
  CommandShortcut,
  Spinner,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastRoot,
  ToastTitle,
  ToastViewport,
  createToastManager,
  useToastManager,
} from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders composable Command and filters entries", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <CommandRoot label="Palette">
      <CommandInput aria-label="Search palette" placeholder="Type..." />
      <CommandList>
        <CommandEmpty>Nothing</CommandEmpty>
        <CommandGroup heading="Docs">
          <CommandEntry value="Open">
            Open
            <CommandShortcut>O</CommandShortcut>
          </CommandEntry>
        </CommandGroup>
        <CommandSeparator />
      </CommandList>
    </CommandRoot>,
  );
  const searchField = document.querySelector('[data-slot="command-input-wrapper"]');
  expect(searchField?.querySelector("svg")).not.toBeNull();
  expect(searchField?.classList.contains("pointer-coarse:h-11")).toBe(true);
  expect(
    screen.getByRole("option", { name: /Open/u }).querySelector('[data-slot="command-shortcut"]')?.textContent,
  ).toBe("O");
  await user.type(screen.getByRole("combobox", { name: "Search palette" }), "zzz");
  expect(screen.getByText("Nothing").getAttribute("data-slot")).toBe("command-empty");
});

function PublishToastList() {
  const { toasts } = useToastManager();
  return (
    <ToastViewport>
      {toasts.map((note) => (
        <ToastRoot key={note.id} toast={note}>
          <ToastTitle />
          <ToastDescription />
          <ToastClose>Dismiss</ToastClose>
        </ToastRoot>
      ))}
    </ToastViewport>
  );
}

test("publishes default toast through external manager and dismisses it", async () => {
  const user = userEvent.setup();
  const manager = createToastManager();
  renderWithUiKit(
    <ToastProvider toastManager={manager}>
      <Button
        onClick={() => manager.add({ title: "Published", description: "Revision 1 is live." })}
        variant="outline"
      >
        Show toast
      </Button>
      <PublishToastList />
      <Spinner label="Loading workspace" />
    </ToastProvider>,
  );
  expect(screen.getByRole("status").textContent).toBe("Loading workspace");
  await user.click(screen.getByRole("button", { name: "Show toast" }));
  const notice = await screen.findByRole("dialog", { name: "Published" });
  expect(notice.getAttribute("data-variant")).toBe("default");
  expect(notice.textContent).toContain("Revision 1 is live.");
  await user.hover(notice);
  await user.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("dialog", { name: "Published" })).toBeNull();
});
