import {
  defaultLocalization,
  defaultPublicContent,
  mergePublicContent,
  type PublicLocalization,
  type UiLabels,
} from "@acme/config";
import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { UiKitProvider } from "../index.ts";

/** The default labels with the given keys replaced, as a published settings version would carry them. */
export function publishedLabels(overrides: Partial<UiLabels>): UiLabels {
  return { ...defaultPublicContent.uiLabels, ...overrides };
}

/**
 * Every label published with its key in front, such as "close: Close". A rendered string then names the key it
 * came from, and a component that ignores the published labels shows the bare default instead.
 */
export const markedLabels: UiLabels = mergePublicContent({
  uiLabels: Object.fromEntries(
    Object.entries(defaultPublicContent.uiLabels).map(([key, value]) => [key, `${key}: ${value}`]),
  ),
}).uiLabels;

export function publishedLocalization(overrides: Partial<PublicLocalization>): PublicLocalization {
  return { ...defaultLocalization, ...overrides };
}

type UiKitRenderOptions = Omit<RenderOptions, "wrapper"> & {
  labels?: UiLabels;
  localization?: PublicLocalization;
};

/** Makes every media query match, as a phone-sized viewport would. Call the returned function to undo it. */
export function stubMobileViewport(): () => void {
  const original = window.matchMedia;
  const matchMobile = (query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
  Object.defineProperty(window, "matchMedia", { value: matchMobile, configurable: true, writable: true });
  return () =>
    Object.defineProperty(window, "matchMedia", { value: original, configurable: true, writable: true });
}

/** Renders inside `UiKitProvider` with the published labels and localization, the defaults unless given. */
export function renderWithUiKit(
  ui: ReactElement,
  {
    labels = defaultPublicContent.uiLabels,
    localization = defaultLocalization,
    ...options
  }: UiKitRenderOptions = {},
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <UiKitProvider labels={labels} localization={localization}>
        {children}
      </UiKitProvider>
    );
  }
  return render(ui, { ...options, wrapper: Wrapper });
}
