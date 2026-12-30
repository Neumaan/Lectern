// @vitest-environment jsdom
import { cleanup, configure, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Combobox, Select } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

// jsdom cannot show a popover, so it reports an open Select as hidden.
configure({ defaultHidden: true });
afterEach(cleanup);

const expectedItemClass =
  "flex cursor-default select-none items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground pointer-coarse:min-h-11";

const items = [
  { value: "slides", label: "Slides" },
  { value: "docs", label: "Docs" },
];

test("opens Select listbox with popup, option and trigger classes and reports selection", async () => {
  const user = userEvent.setup();
  const changes: (string | null)[] = [];
  renderWithUiKit(<Select items={items} label="Artifact" onValueChange={(value) => changes.push(value)} />);
  const trigger = screen.getByRole("combobox", { name: "Artifact" });
  expect(trigger.getAttribute("data-slot")).toBe("select-trigger");
  expect(trigger.textContent).toBe("Artifact");
  expect(trigger.className).toBe(
    "inline-flex min-w-44 items-center justify-between gap-2 rounded-md px-3 text-sm disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive h-9 border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  await user.click(trigger);
  const listbox = await screen.findByRole("listbox");
  expect(listbox.getAttribute("data-slot")).toBe("select-content");
  const option = within(listbox).getByRole("option", { name: "Docs" });
  expect(option.className).toBe(expectedItemClass);
  expect(within(listbox).getByRole("option", { name: "Slides" }).textContent).toBe("Slides");
  await user.click(option);
  expect(changes).toEqual(["docs"]);
  expect(trigger.textContent).toBe("Docs");
});

test("passes controlled Select values and change handlers through to select root", () => {
  renderWithUiKit(
    <div>
      <Select items={items} label="Controlled" value="docs" />
      <Select items={items} label="Interactive" onValueChange={() => {}} value="slides" />
      <Select items={items} label="Uncontrolled" />
    </div>,
  );
  expect(screen.getByRole("combobox", { name: "Controlled" }).textContent).toBe("Docs");
  expect(screen.getByRole("combobox", { name: "Interactive" }).textContent).toBe("Slides");
  expect(screen.getByRole("combobox", { name: "Uncontrolled" }).textContent).toBe("Uncontrolled");
  const formValues = Array.from(document.querySelectorAll("textarea")).map((input) => input.value);
  expect(formValues).toEqual(["docs", "slides", ""]);
});

test("opens Combobox with popup and item classes and filters items", async () => {
  const user = userEvent.setup();
  renderWithUiKit(<Combobox items={["Authorship", "Executive"]} label="Theme" />);
  const input = screen.getByRole("combobox", { name: "Theme" });
  expect(input.getAttribute("data-slot")).toBe("combobox-input");
  expect(input.getAttribute("placeholder")).toBe("Theme");
  expect(input.className).toBe(
    "h-9 w-full rounded-md px-3 text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive border border-input bg-input-bg text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
  );
  await user.click(input);
  await screen.findByRole("listbox");
  const content = document.querySelector('[data-slot="combobox-content"]');
  expect(content?.className).toBe(
    "w-56 p-1 rounded-lg border border-border bg-popover text-popover-foreground shadow-md",
  );
  expect(screen.getByRole("option", { name: "Authorship" }).className).toBe(expectedItemClass);
  expect(screen.getByRole("option", { name: "Executive" }).textContent).toBe("Executive");
  await user.type(input, "Exec");
  expect(screen.queryByRole("option", { name: "Authorship" })).toBeNull();
  expect(screen.getByRole("option", { name: "Executive" }).textContent).toBe("Executive");
});

test("renders Combobox with a custom placeholder instead of the label", () => {
  renderWithUiKit(<Combobox items={["Alpha"]} label="Theme" placeholder="Search themes" />);
  const input = screen.getByRole("combobox", { name: "Theme" });
  expect(input.getAttribute("placeholder")).toBe("Search themes");
});
