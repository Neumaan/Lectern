/**
 * Client-side shell behavior shared by public marketing pages:
 * - compact floating header transition (never swaps links while focus is inside the header)
 * - native `<dialog>` folded 2-sheet menu with focus return and Escape/backdrop close
 * - footer booklet fold-on-approach (`--fold` 0..1, flat under reduced motion / mobile)
 * - theme toggle persisted under `SITE_THEME_STORAGE_KEY`
 * - workspace signed-in check via `@acme/http` `safeFetch`
 */

import { SESSION_STATUS_PATH, sessionStatusSchema } from "@acme/config";
import { safeFetch } from "@acme/http";
import { SITE_THEME_STORAGE_KEY, nextSiteTheme, readSiteTheme, type SiteTheme } from "./theme-preference.ts";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function applyThemePreference(theme: SiteTheme) {
  document.documentElement.dataset["theme"] = theme;
  try {
    localStorage.setItem(SITE_THEME_STORAGE_KEY, theme);
  } catch (error) {
    reportError(error instanceof Error ? error : new Error("Could not save site theme preference."));
  }
  syncThemeToggleButtons(theme);
}

function syncThemeToggleButtons(theme: SiteTheme) {
  const isDark = theme === "dark";
  const text = isDark ? "Dark mode" : "Light mode";
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
    button.setAttribute("aria-pressed", String(isDark));
    const label = button.querySelector<HTMLElement>("[data-theme-label]");
    if (label) label.textContent = text;
    else button.textContent = text;
  }
}

function readSafeStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function setupThemeToggles(signal: AbortSignal) {
  syncThemeToggleButtons(readSiteTheme(readSafeStorage()));
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
    button.addEventListener(
      "click",
      () => {
        const current = document.documentElement.dataset["theme"] === "dark" ? "dark" : "light";
        applyThemePreference(nextSiteTheme(current));
      },
      { signal },
    );
  }
}

function setDropdownOpen(trigger: HTMLButtonElement, open: boolean) {
  trigger.setAttribute("aria-expanded", String(open));
  const panelId = trigger.getAttribute("aria-controls");
  const panel = panelId ? document.getElementById(panelId) : null;
  if (panel) panel.hidden = !open;
}

function closeOtherDropdowns(triggers: readonly HTMLButtonElement[], except?: HTMLButtonElement) {
  for (const trigger of triggers) {
    if (trigger !== except) setDropdownOpen(trigger, false);
  }
}

function bindDropdownDismiss(header: HTMLElement, triggers: readonly HTMLButtonElement[], signal: AbortSignal) {
  document.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Node) || !header.contains(event.target)) closeOtherDropdowns(triggers);
    },
    { signal },
  );
  header.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      const openTrigger = triggers.find((t) => t.getAttribute("aria-expanded") === "true");
      if (!openTrigger) return;
      closeOtherDropdowns(triggers);
      openTrigger.focus();
    },
    { signal },
  );
}

function setupDesktopDropdowns(header: HTMLElement, signal: AbortSignal) {
  const triggers = [...header.querySelectorAll<HTMLButtonElement>("[data-dropdown-trigger]")];
  if (triggers.length === 0) return;

  for (const trigger of triggers) {
    trigger.addEventListener(
      "click",
      () => {
        const nextOpen = trigger.getAttribute("aria-expanded") !== "true";
        closeOtherDropdowns(triggers, trigger);
        setDropdownOpen(trigger, nextOpen);
      },
      { signal },
    );
  }
  bindDropdownDismiss(header, triggers, signal);
}

function bindDialogDismiss(dialog: HTMLDialogElement, signal: AbortSignal) {
  const closeDialog = () => {
    if (dialog.open) dialog.close();
  };
  for (const closeBtn of dialog.querySelectorAll<HTMLButtonElement>("[data-menu-close]")) {
    closeBtn.addEventListener("click", closeDialog, { signal });
  }
  dialog.addEventListener(
    "click",
    (event) => {
      if (event.target === dialog || (event.target instanceof Element && event.target.closest("a[href]"))) {
        closeDialog();
      }
    },
    { signal },
  );
}

function setupMenuDialog(signal: AbortSignal) {
  const dialog = document.querySelector<HTMLDialogElement>(".site-menu-dialog");
  const openBtn = document.querySelector<HTMLButtonElement>("[data-menu-open]");
  if (!dialog || !openBtn) return;

  let lastOpener: HTMLElement | null = null;
  openBtn.addEventListener(
    "click",
    () => {
      lastOpener = openBtn;
      if (!dialog.open) dialog.showModal();
    },
    { signal },
  );
  bindDialogDismiss(dialog, signal);
  dialog.addEventListener(
    "close",
    () => {
      if (lastOpener && document.contains(lastOpener)) lastOpener.focus({ preventScroll: true });
      lastOpener = null;
    },
    { signal },
  );
}

function updateHeaderCompactState(header: HTMLElement, story: HTMLElement | null, hasStorySteps: boolean) {
  if (!story || !hasStorySteps || story.dataset["storyMode"] !== "pinned") {
    if (header.dataset["compact"] !== "false") header.dataset["compact"] = "false";
    return;
  }
  // Never swap header links for step buttons while keyboard focus is inside the header.
  if (document.activeElement instanceof Node && header.contains(document.activeElement)) return;
  const span = Math.max(1, story.offsetHeight - window.innerHeight);
  const inStory = window.scrollY > 60 && window.scrollY < story.offsetTop + span + window.innerHeight * 0.4;
  header.dataset["compact"] = String(inStory);
}

function updateBookletFold(booklet: HTMLElement | null, reducedMotion: boolean) {
  if (!booklet) return;
  if (reducedMotion || window.innerWidth <= 860) {
    booklet.style.setProperty("--fold", "0");
    return;
  }
  const rect = booklet.getBoundingClientRect();
  const enter = clamp((window.innerHeight - rect.top) / (window.innerHeight * 0.75));
  const foldAmount = enter <= 0 || enter >= 1 ? 0 : Math.sin(easeInOutCubic(enter) * Math.PI) * 0.7;
  booklet.style.setProperty("--fold", foldAmount.toFixed(3));
}

function setupHeaderAndBooklet(header: HTMLElement, signal: AbortSignal) {
  const story = document.querySelector<HTMLElement>("[data-story]");
  const booklet = document.querySelector<HTMLElement>("[data-booklet]");
  const hasStorySteps = header.dataset["hasStorySteps"] === "true";
  const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
  let rafId = 0;

  const update = () => {
    rafId = 0;
    header.dataset["scrolled"] = String(window.scrollY > 12);
    updateHeaderCompactState(header, story, hasStorySteps);
    updateBookletFold(booklet, reducedMotion.matches);
  };

  const queueUpdate = () => {
    if (rafId === 0) rafId = window.requestAnimationFrame(update);
  };

  window.addEventListener("scroll", queueUpdate, { passive: true, signal });
  window.addEventListener("resize", queueUpdate, { passive: true, signal });
  header.addEventListener("focusout", queueUpdate, { signal });
  reducedMotion.addEventListener("change", queueUpdate, { signal });
  update();

  return () => {
    if (rafId !== 0) window.cancelAnimationFrame(rafId);
  };
}

function setVisibility(element: HTMLElement, visible: boolean) {
  element.hidden = !visible;
  element.style.display = visible ? "" : "none";
}

async function checkWorkspaceSession() {
  const workspaceLinks = [...document.querySelectorAll<HTMLAnchorElement>("a[data-open-workspace]")];
  const primaryWorkspace = workspaceLinks[0];
  if (!primaryWorkspace) return;

  const deadline = Number(primaryWorkspace.dataset["sessionDeadline"]);
  if (!Number.isFinite(deadline) || deadline <= 0) return;

  const result = await safeFetch(new URL(SESSION_STATUS_PATH, primaryWorkspace.href).href, {
    schema: sessionStatusSchema,
    includeCredentials: true,
    deadlineMs: deadline,
    maxAttempts: 1,
  });

  if (result.isErr()) {
    reportError(new Error(result.error.code));
    return;
  }
  if (!result.value) return;

  for (const link of workspaceLinks) setVisibility(link, true);
  for (const element of document.querySelectorAll<HTMLElement>("[data-signed-in]")) setVisibility(element, true);
  for (const element of document.querySelectorAll<HTMLElement>("[data-signed-out]")) {
    if (element === document.activeElement) primaryWorkspace.focus({ preventScroll: true });
    setVisibility(element, false);
  }
}

export function initSiteShell(): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const header = document.querySelector<HTMLElement>(".site-header");

  setupThemeToggles(signal);
  setupMenuDialog(signal);

  let cleanupScroll = () => {};
  if (header) {
    setupDesktopDropdowns(header, signal);
    cleanupScroll = setupHeaderAndBooklet(header, signal);
  }
  void checkWorkspaceSession();

  return () => {
    controller.abort();
    cleanupScroll();
  };
}
