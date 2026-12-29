// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { CodeBlock, Combobox, Command, DataTable, DatePicker } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";
import { markedLabels, publishedLocalization, renderWithUiKit } from "../ui-kit.tsx";

installJsdomObservers();
afterEach(cleanup);

test("names the copy button before and after copying with the published labels", async () => {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn(() => Promise.resolve()) },
    configurable: true,
  });
  renderWithUiKit(<CodeBlock code="pnpm check" copyable />, { labels: markedLabels });
  const button = screen.getByRole("button", { name: "copyCode: Copy code" });
  expect(button.textContent).toBe("copy: Copy");
  await user.click(button);
  expect(screen.getByRole("button", { name: "copied: Copied" }).textContent).toBe("copied: Copied");
});

test("names the data table's filter, selection and paging with the published labels", () => {
  renderWithUiKit(
    <DataTable
      caption="Templates"
      columns={[{ key: "heading", label: "Heading" }]}
      pageSize={1}
      rowKey={(template) => template.code}
      rows={[
        { code: "tpl-pitch", heading: "Pitch" },
        { code: "tpl-retro", heading: "Retro" },
      ]}
      searchable
      selectable
    />,
    { labels: markedLabels },
  );
  const filter = screen.getByRole("searchbox", { name: "filterRows: Filter rows" });
  expect(filter.getAttribute("placeholder")).toBe("filterRows: Filter rows");
  expect(screen.getByRole("checkbox", { name: "selectAllRows: Select all rows" }).getAttribute("data-slot")).toBe(
    "checkbox",
  );
  expect(screen.getByRole("checkbox", { name: "selectRow: Select row tpl-pitch" }).getAttribute("data-slot")).toBe(
    "checkbox",
  );
  expect(screen.getByText("pageOfTotal: Page 1 of 2").tagName).toBe("SPAN");
  expect(screen.getByRole("button", { name: "previous: Previous" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "next: Next" }).hasAttribute("disabled")).toBe(false);
});

test("prompts and reports empty results in the command palette and combobox with the published labels", async () => {
  const user = userEvent.setup();
  renderWithUiKit(
    <div>
      <Command items={[]} label="Commands" />
      <Combobox items={["Alpha"]} label="Preset" />
      <DatePicker month={12} onSelectDay={() => undefined} year={2026} />
    </div>,
    { labels: markedLabels },
  );
  const search = screen.getByPlaceholderText("searchCommands: Search commands...");
  expect(search.getAttribute("aria-label")).toBe("searchCommands: Search commands...");
  expect(screen.getByText("noCommands: No commands found.").textContent).toBe("noCommands: No commands found.");
  expect(screen.getByRole("button", { name: "selectDate: Select date" }).textContent).toBe(
    "selectDate: Select date",
  );
  await user.type(screen.getByRole("combobox", { name: "Preset" }), "Zeta");
  expect((await screen.findByText("noMatches: No matches found.")).textContent).toBe(
    "noMatches: No matches found.",
  );
});

test("writes the data table's page count in the configured locale's digits", () => {
  renderWithUiKit(
    <DataTable
      caption="Templates"
      columns={[{ key: "heading", label: "Heading" }]}
      pageSize={1}
      rows={[{ heading: "Pitch" }, { heading: "Retro" }]}
    />,
    { localization: publishedLocalization({ locale: "hi-IN-u-nu-deva" }) },
  );
  expect(screen.getByText("Page १ of २").tagName).toBe("SPAN");
});
