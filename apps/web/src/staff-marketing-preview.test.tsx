// @vitest-environment jsdom
import { defaultProductSettings, defaultPublicContent } from "@acme/config";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { MarketingPreview } from "./staff-marketing-preview.tsx";

const { uiLabels } = defaultPublicContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("shows the site-resolved artwork, still motion label and annual interval", () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "https://site.example.test");
  const settings = {
    ...defaultProductSettings,
    marketing: {
      artwork: { src: "/deck.webp", alt: "Deck cover" },
      motionPreset: "still" as const,
      defaultBillingInterval: "annual" as const,
    },
  };
  render(<MarketingPreview settings={settings} uiLabels={uiLabels} />);
  expect(screen.getByRole("img", { name: "Deck cover" }).getAttribute("src")).toBe(
    "https://site.example.test/deck.webp",
  );
  expect(screen.getByText(uiLabels.staffConsoleMotionStillLabel, { exact: true }).textContent).toBe(
    uiLabels.staffConsoleMotionStillLabel,
  );
  expect(screen.getByText(uiLabels.staffConsoleIntervalAnnualLabel, { exact: true }).textContent).toBe(
    uiLabels.staffConsoleIntervalAnnualLabel,
  );
});

test("shows the empty artwork message, story motion label and monthly interval by default", () => {
  render(<MarketingPreview settings={defaultProductSettings} uiLabels={uiLabels} />);
  expect(screen.getByText(uiLabels.staffConsoleNoArtworkMessage).textContent).toBe(
    uiLabels.staffConsoleNoArtworkMessage,
  );
  expect(screen.getByText(uiLabels.staffConsoleMotionStoryLabel, { exact: true }).textContent).toBe(
    uiLabels.staffConsoleMotionStoryLabel,
  );
  expect(screen.getByText(uiLabels.staffConsoleIntervalMonthlyLabel, { exact: true }).textContent).toBe(
    uiLabels.staffConsoleIntervalMonthlyLabel,
  );
});
