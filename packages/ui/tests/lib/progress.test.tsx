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
  expect(document.querySelector('[data-slot="progress-indicator"]')).not.toBeNull();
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
