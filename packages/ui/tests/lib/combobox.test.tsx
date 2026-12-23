// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import {
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxRoot,
} from "../../index.ts";

afterEach(cleanup);

test("renders composable Combobox parts and filters grouped items", async () => {
  const user = userEvent.setup();
  render(
    <ComboboxRoot items={["Alpha", "Beta"]}>
      <ComboboxInput aria-label="Preset" placeholder="Search" />
      <ComboboxContent>
        <ComboboxEmpty>Empty</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxGroup key={item}>
              <ComboboxItem value={item}>{item}</ComboboxItem>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </ComboboxRoot>,
  );
  const input = screen.getByRole("combobox", { name: "Preset" });
  await user.click(input);
  expect((await screen.findByRole("option", { name: "Alpha" })).getAttribute("data-slot")).toBe("combobox-item");
  await user.type(input, "Be");
  expect(screen.queryByRole("option", { name: "Alpha" })).toBeNull();
  expect(screen.getByRole("option", { name: "Beta" }).textContent).toBe("Beta");
});
