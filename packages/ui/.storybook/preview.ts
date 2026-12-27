import { defaultLocalization, defaultPublicContent } from "@acme/config";
import type { Preview } from "@storybook/react-vite";
import { createElement, type ComponentType } from "react";
import { UiKitProvider } from "../index.ts";
import "./preview.css";

/** Renders a story inside the UI kit provider with the default published labels and localization. */
export function withPublishedCopy(Story: ComponentType) {
  return createElement(
    UiKitProvider,
    { labels: defaultPublicContent.uiLabels, localization: defaultLocalization },
    createElement(Story),
  );
}

const preview: Preview = {
  decorators: [withPublishedCopy],
  parameters: {
    a11y: { test: "error" },
    controls: { expanded: true },
  },
};

export default preview;
