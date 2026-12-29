// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { Calendar, DatePicker } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Calendar navigation and range mode calendars", () => {
  renderWithUiKit(
    <div>
      <Calendar className="compact" month={12} onSelectDay={() => {}} year={2026} />
      <Calendar className="wide" mode="range" month={new Date(2026, 11, 1)} />
    </div>,
  );
  const calendars = document.querySelectorAll('[data-slot="calendar"]');
  expect(calendars).toHaveLength(2);
  expect(calendars[0]?.classList.contains("compact")).toBe(true);
  expect(calendars[1]?.classList.contains("wide")).toBe(true);
  expect(calendars[0]?.querySelector("nav")).not.toBeNull();
  expect(calendars[1]?.getAttribute("data-slot")).toBe("calendar");
});

test("auto-closes DatePicker popover after selecting a day", async () => {
  const user = userEvent.setup();
  let pickedDay = 0;
  renderWithUiKit(
    <DatePicker
      month={12}
      onSelectDay={(day) => {
        pickedDay = day;
      }}
      year={2026}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select date" }));
  const dialog = await screen.findByRole("dialog");
  const target = Array.from(dialog.querySelectorAll("button")).find(
    (button) => button.getAttribute("aria-label") === "Dec 15, 2026",
  );
  if (target === undefined) throw new Error("Missing day 15 button");
  await user.click(target);
  expect(pickedDay).toBe(15);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("keeps the chosen month and year when reopening a DatePicker across New Year", async () => {
  const user = userEvent.setup();
  const selections: Date[] = [];
  function Picker() {
    const [day, setDay] = useState(12);
    return (
      <DatePicker
        month={12}
        year={2026}
        selectedDay={day}
        onSelectDay={(next, date) => {
          selections.push(date);
          setDay(next);
        }}
      />
    );
  }
  renderWithUiKit(<Picker />);
  await user.click(screen.getByRole("button", { name: "Dec 12, 2026" }));
  await user.click(await screen.findByRole("button", { name: "Go to the Next Month" }));
  await user.click(screen.getByRole("button", { name: "Jan 5, 2027" }));
  expect(selections).toEqual([new Date(2027, 0, 5)]);
  await user.click(await screen.findByRole("button", { name: "Jan 5, 2027" }));
  const january = await screen.findByRole("grid", { name: "January 2027" });
  expect(within(january).getByRole("gridcell", { selected: true }).textContent).toBe("5");
  await user.click(within(january).getByRole("button", { name: "Jan 5, 2027" }));
  expect(selections).toHaveLength(1);
  expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
});

test.each([
  { year: 2027, month: 12, label: "Dec 5, 2027" },
  { year: 2026, month: 9, label: "Sep 5, 2026" },
])(
  "uses a new controlled date of $label even when the day number stays the same",
  async ({ year, month, label }) => {
    const user = userEvent.setup();
    const { rerender } = renderWithUiKit(
      <DatePicker month={12} year={2026} selectedDay={5} onSelectDay={() => {}} />,
    );
    await user.click(screen.getByRole("button", { name: "Dec 5, 2026" }));
    await user.click(await screen.findByRole("button", { name: "Go to the Next Month" }));
    await user.click(screen.getByRole("button", { name: "Jan 5, 2027" }));
    await waitFor(() => expect(screen.getByRole("button").textContent).toBe("Jan 5, 2027"));
    rerender(<DatePicker month={month} year={year} selectedDay={5} onSelectDay={() => {}} />);
    expect(screen.getByRole("button").textContent).toBe(label);
  },
);
