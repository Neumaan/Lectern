import { formatCopy, formatNumber, type PublicLocalization, type UiLabels } from "@acme/config";
import { createContext, useContext, useMemo, type ReactNode } from "react";

type UiKitSettings = { labels: UiLabels; localization: PublicLocalization };

const UiKitContext = createContext<UiKitSettings | undefined>(undefined);

/**
 * Gives the UI kit the published `uiLabels` and localization. The kit holds no copy or locale of its own, so every
 * app renders it inside this provider with the values it read from the config contract.
 */
export function UiKitProvider({ labels, localization, children }: UiKitSettings & { children: ReactNode }) {
  const value = useMemo(() => ({ labels, localization }), [labels, localization]);
  return <UiKitContext.Provider value={value}>{children}</UiKitContext.Provider>;
}

function useUiKit(): UiKitSettings {
  const settings = useContext(UiKitContext);
  if (settings === undefined) {
    throw new Error("Render the UI kit inside UiKitProvider with the published labels and localization.");
  }
  return settings;
}

export function useUiLabels(): UiLabels {
  return useUiKit().labels;
}

export function useUiLocalization(): PublicLocalization {
  return useUiKit().localization;
}

/** The published page count, such as "Page 2 of 5", with both numbers in the configured locale's digits. */
export function usePageCount(page: number, totalPages: number): string {
  const { labels, localization } = useUiKit();
  return formatCopy(labels.pageOfTotal, {
    page: formatNumber(page, localization),
    totalPages: formatNumber(totalPages, localization),
  });
}
