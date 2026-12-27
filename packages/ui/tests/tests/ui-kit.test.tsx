// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { DatePicker, Spinner } from "../../index.ts";
import {
  markedLabels,
  publishedLabels,
  publishedLocalization,
  renderWithUiKit,
  stubMobileViewport,
} from "../ui-kit.tsx";

afterEach(cleanup);

test("renders with the default published labels and localization unless a test gives others", () => {
  renderWithUiKit(<DatePicker month={12} onSelectDay={() => undefined} selectedDay={27} year={2026} />);
  expect(screen.getByRole("button").textContent).toBe("Dec 27, 2026");
  cleanup();
  renderWithUiKit(<Spinner />, {
    labels: publishedLabels({ loading: "Chargement" }),
    localization: publishedLocalization({ locale: "fr-FR" }),
  });
  expect(screen.getByRole("status").textContent).toBe("Chargement");
});

test("marks every published label with its key", () => {
  expect(markedLabels.close).toBe("close: Close");
  expect(markedLabels.pageOfTotal).toBe("pageOfTotal: Page {page} of {totalPages}");
  expect(Object.values(markedLabels).every((label) => /^[A-Za-z]+: /u.test(label))).toBe(true);
});

test("makes every media query match until the viewport stub is undone", () => {
  const original = window.matchMedia;
  const restore = stubMobileViewport();
  expect(window.matchMedia("(max-width: 767px)").matches).toBe(true);
  restore();
  expect(window.matchMedia).toBe(original);
});
