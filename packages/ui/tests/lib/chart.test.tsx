// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Chart, ChartContainer, ChartLegendContent, ChartStyle, ChartTooltipContent } from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

installJsdomObservers();
afterEach(cleanup);

test("injects light and dark CSS variables via ChartContainer and ChartStyle", () => {
  render(
    <div>
      <ChartContainer config={{ views: { label: "Views", color: "var(--chart-1)" } }} id="views-chart">
        <div>Chart slot</div>
      </ChartContainer>
      <ChartStyle config={{ views: { theme: { light: "var(--chart-1)", dark: "var(--chart-2)" } } }} id="styled" />
    </div>,
  );
  expect(document.querySelector('[data-chart="views-chart"]')?.getAttribute("data-slot")).toBe("chart");
  const styles = Array.from(document.querySelectorAll("style"))
    .map((node) => node.textContent)
    .join("\n");
  expect(styles).toContain("--color-views: var(--chart-1);");
  expect(styles).toContain('html[data-theme="dark"] [data-chart="styled"] { --color-views: var(--chart-2); }');
});

test("guards ChartTooltipContent and ChartLegendContent outside ChartContainer", () => {
  expect(() => render(<ChartTooltipContent active />)).toThrow(
    "Chart subcomponents must be used within a <ChartContainer />",
  );
  expect(() => render(<ChartLegendContent />)).toThrow(
    "Chart subcomponents must be used within a <ChartContainer />",
  );
});

test("lets a keyboard user focus the scroll area of a wide Chart", () => {
  render(<Chart series={[{ label: "Slides", value: 12 }]} title="Usage" />);
  const scrollArea = document.querySelector('[data-slot="chart"] .overflow-x-auto');
  if (!(scrollArea instanceof HTMLElement)) throw new Error("Expected HTMLElement chart scroll area");
  scrollArea.focus();
  expect(document.activeElement).toBe(scrollArea);
});
