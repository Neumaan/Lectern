// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Calendar, DatePicker } from "../../index.ts";
import { markedLabels, publishedLocalization, renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

const german = publishedLocalization({ locale: "de-DE", dateStyle: "long", timeZone: "Pacific/Kiritimati" });

test("writes the calendar's month, weekdays and day names in the configured locale and date style", () => {
  renderWithUiKit(<Calendar month={12} onSelectDay={() => undefined} selectedDay={27} year={2026} />, {
    labels: markedLabels,
    localization: german,
  });
  const grid = screen.getByRole("grid", { name: "Dezember 2026" });
  expect(document.querySelector('[data-slot="calendar"]')?.textContent).toContain("Dezember 2026");
  expect(grid.querySelector("thead")?.textContent).toBe("SoMoDiMiDoFrSa");
  expect(grid.querySelector('th[aria-label="Sonntag"]')?.textContent).toBe("So");
  expect(screen.getByRole("navigation", { name: "calendarNavigation: Navigation bar" }).tagName).toBe("NAV");
  expect(screen.getByRole("button", { name: "27. Dezember 2026" }).textContent).toBe("27");
  expect(screen.getByRole("button", { name: "previousMonth: Go to the Previous Month" }).tagName).toBe("BUTTON");
  expect(screen.getByRole("button", { name: "nextMonth: Go to the Next Month" }).tagName).toBe("BUTTON");
});

test("shows the picked day in the configured locale and date style", () => {
  renderWithUiKit(<DatePicker month={12} onSelectDay={() => undefined} selectedDay={27} year={2026} />, {
    localization: publishedLocalization({ locale: "de-DE", dateStyle: "short" }),
  });
  expect(screen.getByRole("button").textContent).toBe("27.12.26");
});
