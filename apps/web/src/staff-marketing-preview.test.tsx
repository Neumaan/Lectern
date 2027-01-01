// @vitest-environment jsdom
import { defaultProductSettings, defaultPublicContent } from "@acme/config";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { MarketingPreview } from "./staff-marketing-preview.tsx";

const { copy } = defaultPublicContent;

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
  render(<MarketingPreview copy={copy} settings={settings} />);
  expect(screen.getByRole("img", { name: "Deck cover" }).getAttribute("src")).toBe(
    "https://site.example.test/deck.webp",
  );
  expect(screen.getByText(copy.staffConsoleMotionStillLabel, { exact: true }).textContent).toBe(
    copy.staffConsoleMotionStillLabel,
  );
  expect(screen.getByText(copy.staffConsoleIntervalAnnualLabel, { exact: true }).textContent).toBe(
    copy.staffConsoleIntervalAnnualLabel,
  );
});

test("shows the empty artwork message, story motion label and monthly interval by default", () => {
  render(<MarketingPreview copy={copy} settings={defaultProductSettings} />);
  expect(screen.getByText(copy.staffConsoleNoArtworkMessage).textContent).toBe(copy.staffConsoleNoArtworkMessage);
  expect(screen.getByText(copy.staffConsoleMotionStoryLabel, { exact: true }).textContent).toBe(
    copy.staffConsoleMotionStoryLabel,
  );
  expect(screen.getByText(copy.staffConsoleIntervalMonthlyLabel, { exact: true }).textContent).toBe(
    copy.staffConsoleIntervalMonthlyLabel,
  );
});
