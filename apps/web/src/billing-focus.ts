import { useEffect } from "react";

/** The browser can restore a page as it was left, with its buttons still waiting for the payment page. */
export function useRestoredPage(unlock: () => void) {
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) unlock();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [unlock]);
}

/** Brings the reason into view, because the button that caused it can be far down the page. */
export function focusReason(node: HTMLElement | null) {
  node?.focus();
}
