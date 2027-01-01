export const SITE_THEME_STORAGE_KEY = "site-theme";

export type SiteTheme = "light" | "dark";

/** Resolves a stored preference to a supported site theme, defaulting to light even for unknown values. */
export function parseSiteTheme(raw: unknown): SiteTheme {
  return raw === "dark" ? "dark" : "light";
}

/** Toggles between light and dark site themes. */
export function nextSiteTheme(current: SiteTheme): SiteTheme {
  return current === "dark" ? "light" : "dark";
}

/** Reads the remembered site theme safely from storage, defaulting to light when unavailable. */
export function readSiteTheme(storage: Pick<Storage, "getItem"> | undefined): SiteTheme {
  if (!storage) return "light";
  try {
    return parseSiteTheme(storage.getItem(SITE_THEME_STORAGE_KEY));
  } catch {
    return "light";
  }
}

/**
 * Builds the inline pre-paint script that applies the remembered site theme before stylesheets paint.
 * Always defaults to light when nothing is saved, ignoring the device color scheme.
 */
export function buildThemeInitScript(): string {
  const key = JSON.stringify(SITE_THEME_STORAGE_KEY);
  return `(()=>{let t="light";try{if(localStorage.getItem(${key})==="dark")t="dark";}catch{}document.documentElement.dataset.theme=t;})();`;
}
