// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { InputOtp, Sidebar, SidebarProvider, SidebarTrigger, Slider } from "../../index.ts";
import { markedLabels, publishedLocalization, renderWithUiKit, stubMobileViewport } from "../ui-kit.tsx";

afterEach(cleanup);

const devanagari = publishedLocalization({ locale: "hi-IN-u-nu-deva" });

function thumbNames(name?: string) {
  const root = name === undefined ? document : screen.getByRole("group", { name });
  return [...root.querySelectorAll('input[type="range"]')].map((thumb) => thumb.getAttribute("aria-label"));
}

test("names slider thumbs with the published labels and the locale's digits", () => {
  renderWithUiKit(<Slider defaultValue={[15, 75]} />, { labels: markedLabels, localization: devanagari });
  expect(thumbNames()).toEqual(["sliderThumb: Thumb १", "sliderThumb: Thumb २"]);
  cleanup();
  renderWithUiKit(<Slider aria-label="Range" defaultValue={[15, 75]} />, { labels: markedLabels });
  expect(thumbNames("Range")).toEqual([
    "labelledSliderThumb: Range thumb 1",
    "labelledSliderThumb: Range thumb 2",
  ]);
});

test("names one-time-code digits with the published labels and the locale's digits", () => {
  renderWithUiKit(
    <div>
      <InputOtp length={2} />
      <InputOtp aria-label="Code" length={3} />
    </div>,
    { labels: markedLabels, localization: devanagari },
  );
  const named = [...document.querySelectorAll('input[type="text"][aria-label]')];
  expect(named.map((input) => input.getAttribute("aria-label"))).toEqual([
    "otpDigit: Digit २",
    "labelledOtpDigit: Code, digit २",
    "labelledOtpDigit: Code, digit ३",
  ]);
});

test("titles the mobile sidebar with the published label", () => {
  const restoreViewport = stubMobileViewport();
  try {
    renderWithUiKit(
      <SidebarProvider>
        <Sidebar>Links</Sidebar>
        <SidebarTrigger />
      </SidebarProvider>,
      { labels: markedLabels },
    );
    fireEvent.click(screen.getByRole("button", { name: "toggleSidebar: Toggle Sidebar" }));
    expect(screen.getByRole("dialog", { name: "sidebar: Sidebar" }).getAttribute("data-mobile")).toBe("true");
  } finally {
    restoreViewport();
  }
});
