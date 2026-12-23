// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Calendar, Carousel, Chart, DatePicker } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("selects a day on the calendar and renders the date picker", () => {
  let chosen = 0;
  render(
    <div>
      <Calendar month={12} onSelectDay={(day) => (chosen = day)} selectedDay={5} year={2026} />
      <DatePicker month={12} onSelectDay={() => {}} selectedDay={5} year={2026} />
    </div>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^12, .*December 2026$/i }));
  expect(chosen).toBe(12);
  expect(screen.getByRole("button", { name: "2026-12-05" }).textContent).toBe("2026-12-05");
});

test("navigates to the last slide and renders the chart caption", () => {
  render(
    <div>
      <Carousel items={[<div key="1">First</div>, <div key="2">Second</div>]} label="Slides" />
      <Chart series={[{ label: "Slate", value: 4 }]} title="Usage" />
    </div>,
  );
  expect(screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("2 / 2").textContent).toBe("2 / 2");
  expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByRole("figure").querySelector("figcaption")?.textContent).toBe("Usage");
});
