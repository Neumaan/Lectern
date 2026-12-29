// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Calendar, Carousel, Chart, DatePicker } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";
import {
  installJsdomObservers,
  installSynchronousAnimationFrame,
} from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
installSynchronousAnimationFrame();
afterEach(cleanup);

function query(root: ParentNode, selector: string): Element {
  const found = root.querySelector(selector);
  if (!found) throw new Error(`Missing element ${selector}`);
  return found;
}

test("renders Calendar classes for caption, weekdays, weeks, buttons and selected days", () => {
  const chosen: number[] = [];
  renderWithUiKit(<Calendar month={12} onSelectDay={(day) => chosen.push(day)} selectedDay={5} year={2026} />);
  const calendar = query(document, '[data-slot="calendar"]');
  expect(calendar.className).toBe("w-fit rounded-md border border-border bg-surface-elevated p-3");
  expect(query(calendar, ".mb-2").className).toContain(
    "mb-2 text-center text-sm font-medium tabular-nums text-foreground",
  );
  expect(calendar.textContent).toContain("December 2026");
  expect(query(calendar, ".grid-cols-7.gap-1.text-center").className).toBe(
    "grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground",
  );
  expect(query(calendar, "tbody tr").className).toBe("grid grid-cols-7 gap-1");
  const day = screen.getByRole("button", { name: "Dec 12, 2026" });
  expect(day.className).toBe("size-8 rounded-sm text-xs tabular-nums text-foreground hover:bg-accent");
  fireEvent.click(day);
  expect(chosen).toEqual([12]);
  const selected = screen.getByRole("button", { name: "Dec 5, 2026" });
  expect(query(calendar, '[data-day="2026-12-05"]').className).toBe(
    "rdp-day rounded-sm bg-primary text-primary-foreground",
  );
  fireEvent.click(selected);
  expect(chosen).toEqual([12]);
});

test("renders Calendar without a selected day and maps the selected month and year", () => {
  const chosen: number[] = [];
  renderWithUiKit(<Calendar month={1} onSelectDay={(day) => chosen.push(day)} year={2026} />);
  const calendar = document.querySelector('[data-slot="calendar"]');
  expect(calendar?.textContent).toContain("January 2026");
  expect(calendar?.querySelector(".bg-primary")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Jan 3, 2026" }));
  expect(chosen).toEqual([3]);
});

test("renders DatePicker placeholder and formats selected dates in the configured date style", () => {
  renderWithUiKit(
    <div>
      <DatePicker month={3} onSelectDay={() => {}} selectedDay={5} year={2026} />
      <DatePicker month={11} onSelectDay={() => {}} selectedDay={9} year={2026} />
      <DatePicker month={3} onSelectDay={() => {}} year={2026} />
    </div>,
  );
  expect(screen.getByRole("button", { name: "Mar 5, 2026" }).textContent).toBe("Mar 5, 2026");
  expect(screen.getByRole("button", { name: "Nov 9, 2026" }).textContent).toBe("Nov 9, 2026");
  expect(screen.getByRole("button", { name: "Select date" }).textContent).toBe("Select date");
});

test("opens DatePicker popovers with and without a selected day and selects a day", async () => {
  const user = userEvent.setup();
  const chosen: number[] = [];
  renderWithUiKit(
    <div>
      <DatePicker month={12} onSelectDay={(day) => chosen.push(day)} selectedDay={5} year={2026} />
      <DatePicker month={12} onSelectDay={(day) => chosen.push(day)} year={2026} />
    </div>,
  );
  await user.click(screen.getByRole("button", { name: "Dec 5, 2026" }));
  const popover = await screen.findByRole("dialog");
  expect(popover.getAttribute("data-slot")).toBe("popover-content");
  expect(popover.className).toContain("w-auto p-0");
  expect(popover.querySelector(".bg-primary")).not.toBeNull();
  await user.click(screen.getByRole("button", { name: "Dec 14, 2026" }));
  expect(chosen).toEqual([14]);
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Select date" }));
  const second = await screen.findByRole("dialog");
  expect(second.querySelector(".bg-primary")).toBeNull();
});

test("renders Carousel classes and clamps index between first and last slides", () => {
  renderWithUiKit(
    <Carousel
      items={[<p key="a">Card A</p>, <p key="b">Card B</p>, <p key="c">Card C</p>]}
      label="Preview cards"
    />,
  );
  const section = screen.getByRole("region", { name: "Preview cards" });
  expect(section.getAttribute("data-slot")).toBe("carousel");
  expect(section.className).toBe("grid gap-3");
  expect(section.querySelector(".overflow-hidden")?.className).toBe(
    "overflow-hidden rounded-md border border-border bg-surface-elevated",
  );
  expect(section.querySelector(".flex")?.className).toBe("flex");
  expect(section.querySelectorAll('[aria-roledescription="slide"]')).toHaveLength(3);
  expect(section.querySelector('[aria-roledescription="slide"]')?.className).toBe(
    "min-w-0 shrink-0 basis-full p-4",
  );
  expect(screen.getByText("1 / 3").className).toBe("text-xs tabular-nums text-muted-foreground");
  const previous = screen.getByRole<HTMLButtonElement>("button", { name: "Previous" });
  const next = screen.getByRole<HTMLButtonElement>("button", { name: "Next" });
  expect(previous.disabled).toBe(true);
  expect(next.disabled).toBe(false);
  fireEvent.click(next);
  fireEvent.click(next);
  expect(screen.getByText("3 / 3").textContent).toBe("3 / 3");
  expect(next.disabled).toBe(true);
  fireEvent.click(previous);
  expect(screen.getByText("2 / 3").textContent).toBe("2 / 3");
  fireEvent.click(previous);
  expect(screen.getByText("1 / 3").textContent).toBe("1 / 3");
  expect(previous.disabled).toBe(true);
});

test("renders Chart figure, palette cycling fills and rounded bar paths", async () => {
  renderWithUiKit(
    <Chart
      series={[
        { label: "One", value: 1 },
        { label: "Two", value: 2 },
        { label: "Three", value: 3 },
        { label: "Four", value: 4 },
        { label: "Five", value: 5 },
        { label: "Six", value: 6 },
        { label: "Seven", value: 7 },
      ]}
      title="Usage"
    />,
  );
  const figure = screen.getByRole("figure");
  expect(figure.getAttribute("data-slot")).toBe("chart");
  expect(figure.className).toBe("rounded-md border border-border bg-surface-elevated p-4");
  const caption = figure.querySelector("figcaption");
  expect(caption?.className).toBe("mb-3 text-sm font-medium text-foreground");
  expect(caption?.textContent).toBe("Usage");
  expect(figure.querySelector(".overflow-x-auto")).not.toBeNull();
  await waitFor(() => {
    const fills = Array.from(figure.querySelectorAll("path[fill^='var(--chart-']")).map((path) =>
      path.getAttribute("fill"),
    );
    expect(fills).toEqual([
      "var(--chart-1)",
      "var(--chart-2)",
      "var(--chart-3)",
      "var(--chart-4)",
      "var(--chart-5)",
      "var(--chart-6)",
      "var(--chart-1)",
    ]);
  });
  const barPath = figure.querySelector(".recharts-bar-rectangle path");
  expect(barPath?.getAttribute("d")).toContain("A");
});
