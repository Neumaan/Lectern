import { APP_ROUTES } from "@acme/config";

export const signInGuide = {
  path: `${APP_ROUTES.help}/sign-in`,
  title: "Signing in and account access",
  description: "Find your email code, sign in with Google, and check invitation access.",
} as const;

/** Starlight displays the shortcut with the search text on desktop and only an icon on mobile. */
export function syncSearchButtonLabel(button: HTMLButtonElement, desktop: boolean): void {
  const label = button.dataset["searchLabel"] ?? button.getAttribute("aria-label");
  const text = button.querySelector("span");
  if (!label || !text) return;
  button.dataset["searchLabel"] = label;
  if (desktop) {
    text.removeAttribute("aria-hidden");
    button.removeAttribute("aria-label");
  } else {
    text.setAttribute("aria-hidden", "true");
    button.setAttribute("aria-label", label);
  }
}

export function alignSearchButtonLabels(): void {
  const desktop = window.matchMedia("(min-width: 50rem)");
  for (const button of document.querySelectorAll<HTMLButtonElement>("site-search button[data-open-modal]")) {
    const sync = () => syncSearchButtonLabel(button, desktop.matches);
    sync();
    desktop.addEventListener("change", sync);
  }
}
