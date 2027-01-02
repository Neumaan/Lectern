// @vitest-environment jsdom
import {
  defaultProductSettings,
  defaultPublicContent,
  marketingSettingsFor,
  type ProductSettings,
} from "@acme/config";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { MarketingPreview } from "./staff-marketing-preview.tsx";

const { uiLabels } = defaultPublicContent;
const baseMarketing = marketingSettingsFor(defaultProductSettings);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function requireFrame(): HTMLElement {
  const frame = document.querySelector("[data-preview-width]");
  if (!(frame instanceof HTMLElement)) throw new Error("Missing preview frame.");
  return frame;
}

function buildRichPreviewSettings(): ProductSettings {
  return {
    ...defaultProductSettings,
    marketing: {
      ...baseMarketing,
      artwork: { src: "/hero.webp", alt: "Hero art" },
      motionPreset: "still",
      defaultBillingInterval: "annual",
      recommendedPlan: "pro",
      countries: ["US", "IN"],
      header: buildHeaderFixture(),
      sections: buildSectionsFixture(),
      footer: buildFooterFixture(),
      copyright: "Copyright Test",
    },
  };
}

function buildHeaderFixture() {
  return [
    { label: "Second link", href: "/pricing" as const, position: 2, visible: true },
    { label: "First link", href: "/features" as const, position: 1, visible: true },
    { label: "Hidden link", href: "/templates" as const, position: 3, visible: false },
    {
      label: "Empty group",
      position: 4,
      visible: true,
      items: [{ label: "Hidden child", href: "/examples" as const, visible: false }],
    },
    {
      label: "Active group",
      position: 5,
      visible: true,
      items: [
        { label: "Visible child", href: "/help" as const, visible: true },
        { label: "Unset status", href: "/status" as const, visible: true },
      ],
    },
  ];
}

function buildSectionsFixture() {
  return [
    {
      key: "pricing" as const,
      headline: "Second section",
      body: "Pricing details",
      action: { label: "View plans", href: "/pricing" as const },
      position: 2,
      visible: true,
    },
    {
      key: "hero" as const,
      headline: "First section",
      body: "Intro copy",
      action: { label: "Start now", href: "/sign-up" as const },
      position: 1,
      visible: true,
    },
    { key: "faq" as const, headline: "Hidden section", position: 3, visible: false },
  ];
}

function buildFooterFixture() {
  return [
    {
      label: "Footer second",
      position: 2,
      visible: true,
      items: [{ label: "Contact", href: "/contact" as const, visible: true }],
    },
    {
      label: "Footer first",
      position: 1,
      visible: true,
      items: [{ label: "Docs", href: "/help" as const, visible: true }],
    },
    {
      label: "Footer empty",
      position: 3,
      visible: true,
      items: [{ label: "Terms hidden", href: "/legal/terms" as const, visible: false }],
    },
  ];
}

function assertPreviewHeader() {
  const header = document.querySelector("[data-preview-header]");
  if (!(header instanceof HTMLElement)) throw new Error("Missing preview header.");
  expect(Array.from(header.querySelectorAll(":scope > ul > li > span"), (node) => node.textContent)).toEqual([
    "First link",
    "Second link",
    "Active group",
  ]);
  expect(within(header).queryByText("Hidden link")).toBeNull();
  expect(within(header).queryByText("Empty group")).toBeNull();
  expect(within(header).queryByText("Unset status")).toBeNull();
  expect(within(header).getByText("Visible child").textContent).toBe("Visible child");
}

function assertPreviewSections() {
  const sectionContainer = document.querySelector("[data-preview-sections]");
  if (!(sectionContainer instanceof HTMLElement)) throw new Error("Missing preview sections.");
  expect(Array.from(sectionContainer.querySelectorAll("h4"), (node) => node.textContent)).toEqual([
    "First section",
    "Second section",
  ]);
  expect(within(sectionContainer).getByText("Intro copy").textContent).toBe("Intro copy");
  expect(within(sectionContainer).getByText("Start now").textContent).toBe("Start now");
  expect(within(sectionContainer).getByText("Pricing details").textContent).toBe("Pricing details");
  expect(within(sectionContainer).getByText("View plans").textContent).toBe("View plans");
  expect(within(sectionContainer).queryByText("Hidden section")).toBeNull();
}

function assertPreviewFooter() {
  const footer = document.querySelector("[data-preview-footer]");
  if (!(footer instanceof HTMLElement)) throw new Error("Missing preview footer.");
  expect(Array.from(footer.querySelectorAll("p.font-medium"), (node) => node.textContent)).toEqual([
    "Footer first",
    "Footer second",
  ]);
  expect(within(footer).queryByText("Footer empty")).toBeNull();
  expect(within(footer).getByText("Copyright Test").textContent).toBe("Copyright Test");
}

function assertWidthChange(button: HTMLElement, previous: HTMLElement, width: string) {
  const frame = requireFrame();
  fireEvent.click(button);
  expect([
    button.getAttribute("aria-pressed"),
    previous.getAttribute("aria-pressed"),
    frame.getAttribute("data-preview-width"),
    frame.style.width,
  ]).toEqual(["true", "false", width, `${width}px`]);
}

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

test("switches preview viewport widths and appearances with accessible pressed state", () => {
  render(<MarketingPreview settings={defaultProductSettings} uiLabels={uiLabels} />);
  const frame = requireFrame();
  const phone = screen.getByRole("button", { name: "Phone (360px)" });
  const tablet = screen.getByRole("button", { name: "Tablet (768px)" });
  const desktop = screen.getByRole("button", { name: "Desktop (1280px)" });
  const light = screen.getByRole("button", { name: "Light" });
  const dark = screen.getByRole("button", { name: "Dark" });

  expect([
    desktop.getAttribute("aria-pressed"),
    tablet.getAttribute("aria-pressed"),
    phone.getAttribute("aria-pressed"),
    frame.getAttribute("data-preview-width"),
    frame.style.width,
    frame.style.maxWidth,
  ]).toEqual(["true", "false", "false", "1280", "1280px", "100%"]);
  expect([
    light.getAttribute("aria-pressed"),
    dark.getAttribute("aria-pressed"),
    frame.getAttribute("data-theme"),
    frame.getAttribute("data-preview-theme"),
  ]).toEqual(["true", "false", "light", "light"]);

  assertWidthChange(phone, desktop, "360");
  assertWidthChange(tablet, phone, "768");

  fireEvent.click(dark);
  expect([
    dark.getAttribute("aria-pressed"),
    light.getAttribute("aria-pressed"),
    frame.getAttribute("data-theme"),
    frame.getAttribute("data-preview-theme"),
    frame.style.colorScheme,
  ]).toEqual(["true", "false", "dark", "dark", "dark"]);
});

test("renders ordered visible header, sections, footer and omits disabled or empty items without network calls", () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "https://site.example.test");
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  render(<MarketingPreview settings={buildRichPreviewSettings()} uiLabels={uiLabels} />);

  assertPreviewHeader();
  assertPreviewSections();
  const img = screen.getByRole("img", { name: "Hero art" });
  expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(img.getAttribute("src")).toBe("https://site.example.test/hero.webp");
  expect(screen.getByText("pro").textContent).toBe("pro");
  expect(screen.getByText("2 (US, IN)").textContent).toBe("2 (US, IN)");
  assertPreviewFooter();
  expect(document.querySelector("iframe")).toBeNull();
  expect(fetchSpy).not.toHaveBeenCalled();
});
