// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Command, CommandDialog } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

const baseItems = [
  { id: "new", label: "New deck", onSelect: () => {} },
  { id: "export", label: "Export file", onSelect: () => {} },
];

test("renders Command root, input, list and item classes with default placeholder", () => {
  let selected = "";
  renderWithUiKit(
    <Command items={[{ id: "new", label: "New deck", onSelect: () => (selected = "new") }]} label="Commands" />,
  );
  const root = document.querySelector('[data-slot="command"]');
  expect(root?.className).toBe(
    "w-full min-w-0 max-w-md overflow-hidden p-2 rounded-lg border border-border bg-popover text-popover-foreground shadow-md",
  );
  const input = screen.getByRole("combobox");
  expect(input.getAttribute("aria-label")).toBe("Search commands...");
  expect(input.getAttribute("placeholder")).toBe("Search commands...");
  expect(input.className).toBe(
    "mb-2 flex h-9 w-full rounded-md border border-border bg-surface-elevated px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base text-foreground placeholder:text-muted-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  const option = screen.getByRole("option", { name: "New deck" });
  expect(option.className).toContain(
    "flex cursor-default select-none items-center gap-2 rounded-sm px-2.5 py-1.5",
  );
  expect(option.className).toContain("data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground");
  expect(option.className).toContain("data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground");
  expect(screen.getByRole("listbox").className).toBe("max-h-72 overflow-y-auto overflow-x-hidden");
  expect(selected).toBe("");
});

test("renders a custom Command placeholder and the no-results empty state", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<Command items={baseItems} label="Actions" placeholder="Find actions" />);
  const input = screen.getByRole("combobox");
  expect(input.getAttribute("aria-label")).toBe("Find actions");
  expect(input.getAttribute("placeholder")).toBe("Find actions");
  await user.type(input, "zzz");
  const empty = screen.getByText("No commands found.");
  expect(empty.className).toBe("text-sm text-muted-foreground data-[empty]:px-2.5 data-[empty]:py-2");
  expect(screen.queryByRole("option")).toBeNull();
});

test("renders CommandDialog with an sr-only title and command inside the dialog content", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <CommandDialog
      items={[{ id: "new", label: "New deck", onSelect: () => {} }]}
      label="Command palette"
      trigger={<button type="button">Open palette</button>}
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Open palette" }));
  const dialog = await screen.findByRole("dialog", { name: "Command palette" });
  expect(dialog.className).toBe(
    "w-full max-w-md rounded-lg border border-border bg-popover text-popover-foreground shadow-md p-2",
  );
  expect(dialog.querySelector("h2")?.className).toBe(
    "text-lg font-semibold leading-none tracking-tight text-foreground sr-only",
  );
  expect(dialog.querySelector("h2")?.textContent).toBe("Command palette");
  expect(dialog.querySelector('[data-slot="command"]')).not.toBeNull();
  expect(dialog.querySelector('[data-slot="command"]')?.className).toContain("p-2");
  await user.click(screen.getByRole("option", { name: "New deck" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
