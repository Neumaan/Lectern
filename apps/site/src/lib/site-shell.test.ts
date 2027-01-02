// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from "vitest";
import { initSiteShell } from "./site-shell.ts";
import { SITE_THEME_STORAGE_KEY } from "./theme-preference.ts";

let cleanup: (() => void) | undefined;

function installBrowserApis() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    },
  });
}

function renderShell() {
  document.body.innerHTML = [
    '<header class="site-header" data-compact="false" data-scrolled="false" data-has-story-steps="true">',
    '<a class="site-logo" href="/">Home</a>',
    '<button type="button" data-dropdown-trigger aria-expanded="false" aria-controls="panel-0">Product</button>',
    '<div id="panel-0" hidden><a href="/features">Features</a></div>',
    '<button type="button" data-menu-open>Menu</button>',
    "</header>",
    '<section data-story data-story-mode="pinned"></section>',
    '<dialog class="site-menu-dialog"><button type="button" data-menu-close>Close</button></dialog>',
    '<button type="button" data-theme-toggle aria-pressed="false"><span data-theme-label>Light mode</span></button>',
  ].join("");
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset["theme"] = "light";
  installBrowserApis();
  renderShell();
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

test("persists theme toggle choice to localStorage and updates aria-pressed and label", () => {
  cleanup = initSiteShell();
  const toggle = document.querySelector<HTMLButtonElement>("[data-theme-toggle]");
  const label = toggle?.querySelector<HTMLElement>("[data-theme-label]");

  toggle?.click();
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(localStorage.getItem(SITE_THEME_STORAGE_KEY)).toBe("dark");
  expect(toggle?.getAttribute("aria-pressed")).toBe("true");
  expect(label?.textContent).toBe("Dark mode");

  toggle?.click();
  expect(document.documentElement.dataset["theme"]).toBe("light");
  expect(localStorage.getItem(SITE_THEME_STORAGE_KEY)).toBe("light");
  expect(label?.textContent).toBe("Light mode");
});

test("closes open dropdown on Escape and returns focus to the trigger", () => {
  cleanup = initSiteShell();
  const trigger = document.querySelector<HTMLButtonElement>("[data-dropdown-trigger]");
  const panel = document.getElementById("panel-0");

  trigger?.click();
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  expect(panel?.hidden).toBe(false);

  trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  expect(panel?.hidden).toBe(true);
  expect(document.activeElement).toBe(trigger);
});

test("opens and closes menu dialog and returns focus to opener", () => {
  cleanup = initSiteShell();
  const opener = document.querySelector<HTMLButtonElement>("[data-menu-open]");
  const closer = document.querySelector<HTMLButtonElement>("[data-menu-close]");
  const dialog = document.querySelector<HTMLDialogElement>(".site-menu-dialog");

  opener?.click();
  expect(dialog?.open).toBe(true);
  closer?.click();
  expect(dialog?.open).toBe(false);
  expect(document.activeElement).toBe(opener);
});

test("does not switch header to compact mode while keyboard focus is inside the header", () => {
  const story = document.querySelector<HTMLElement>("[data-story]");
  if (story) {
    Object.defineProperty(story, "offsetHeight", { configurable: true, value: 4000 });
    Object.defineProperty(story, "offsetTop", { configurable: true, value: 0 });
  }
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  Object.defineProperty(window, "scrollY", { configurable: true, value: 500 });

  const header = document.querySelector<HTMLElement>(".site-header");
  const logo = document.querySelector<HTMLAnchorElement>(".site-logo");
  logo?.focus();

  cleanup = initSiteShell();
  expect(header?.dataset["compact"]).toBe("false");
});
