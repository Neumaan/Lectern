// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressRoot,
  ProgressTrack,
  ProgressValue,
} from "../../index.ts";

afterEach(cleanup);

test("renders indeterminate Progress and composable Progress parts", () => {
  render(
    <div>
      <Progress label="Syncing" value={null} />
      <ProgressRoot value={50}>
        <ProgressLabel>Manual</ProgressLabel>
        <ProgressValue />
        <ProgressTrack>
          <ProgressIndicator />
        </ProgressTrack>
      </ProgressRoot>
    </div>,
  );
  const bars = screen.getAllByRole("progressbar");
  expect(bars[0]?.getAttribute("aria-valuenow")).toBeNull();
  expect(bars[1]?.getAttribute("aria-valuenow")).toBe("50");
  expect(document.querySelector('[data-slot="progress-label"]')?.textContent).toBe("Syncing");
  expect(document.querySelector('[data-slot="progress-value"]')).not.toBeNull();
  expect(document.querySelector('[data-slot="progress-track"]')).not.toBeNull();
  const indicators = document.querySelectorAll('[data-slot="progress-indicator"]');
  expect(indicators).toHaveLength(2);
  expect(indicators[0]?.hasAttribute("data-indeterminate")).toBe(true);
  expect(indicators[0]?.className).toContain("data-[indeterminate]:w-1/3");
  expect(indicators[0]?.className).toContain("data-[indeterminate]:animate-pulse");
});

test("marks ProgressIndicator as indeterminate when ProgressRoot value is null", () => {
  render(
    <ProgressRoot value={null}>
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </ProgressRoot>,
  );
  const indicator = document.querySelector('[data-slot="progress-indicator"]');
  expect(indicator?.hasAttribute("data-indeterminate")).toBe(true);
});
