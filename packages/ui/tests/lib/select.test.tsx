// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectRoot,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../../index.ts";

afterEach(cleanup);

test("renders composable Select with group label, separator and check indicator", async () => {
  const user = userEvent.setup();
  render(
    <SelectRoot defaultValue="draft">
      <SelectTrigger aria-label="Stage" size="sm">
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Workflow</SelectLabel>
          <SelectItem value="draft">Draft</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value="done">Done</SelectItem>
      </SelectContent>
    </SelectRoot>,
  );
  const trigger = screen.getByRole("combobox", { name: "Stage" });
  expect(trigger.getAttribute("data-size")).toBe("sm");
  await user.click(trigger);
  const listbox = await screen.findByRole("listbox");
  expect(within(listbox).getByText("Workflow").getAttribute("data-slot")).toBe("select-label");
  expect(listbox.querySelector('[data-slot="select-separator"]')?.tagName).toBe("DIV");
  const draft = within(listbox).getByRole("option", { name: "Draft" });
  expect(draft.getAttribute("data-slot")).toBe("select-item");
  expect(draft.querySelector("svg")).not.toBeNull();
});
