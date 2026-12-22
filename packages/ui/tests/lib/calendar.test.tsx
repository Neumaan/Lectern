// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Calendar, DatePicker } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("renders Calendar navigation and range mode calendars", () => {
  render(
    <div>
      <Calendar month={12} onSelectDay={() => {}} year={2026} />
      <Calendar mode="range" month={new Date(2026, 11, 1)} />
    </div>,
  );
  const calendars = document.querySelectorAll('[data-slot="calendar"]');
  expect(calendars).toHaveLength(2);
  expect(calendars[0]?.querySelector("nav")).not.toBeNull();
  expect(calendars[1]?.getAttribute("data-slot")).toBe("calendar");
});

test("auto-closes DatePicker popover after selecting a day", async () => {
  const user = userEvent.setup();
  let pickedDay = 0;
  render(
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
  const target = Array.from(dialog.querySelectorAll("button")).find((button) =>
    /^15, .*December 2026$/i.test(button.getAttribute("aria-label") ?? ""),
  );
  if (target === undefined) throw new Error("Missing day 15 button");
  await user.click(target);
  expect(pickedDay).toBe(15);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
