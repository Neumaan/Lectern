// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../../index.ts";

afterEach(cleanup);

test("renders AlertTitle, AlertDescription and AlertAction composable slots", () => {
  render(
    <div>
      <AlertTitle className="tracking-tight">Heads up</AlertTitle>
      <AlertDescription className="text-xs">Check sharing.</AlertDescription>
      <AlertAction>Fix</AlertAction>
    </div>,
  );
  expect(document.querySelector('[data-slot="alert-title"]')?.textContent).toBe("Heads up");
  expect(document.querySelector('[data-slot="alert-description"]')?.textContent).toBe("Check sharing.");
  expect(document.querySelector('[data-slot="alert-action"]')?.textContent).toBe("Fix");
});

test("forwards custom className on Alert and sets alert role for destructive tone", () => {
  render(
    <Alert className="mt-2" title="Sync error" variant="destructive">
      Reconnect storage.
    </Alert>,
  );
  const banner = screen.getByRole("alert");
  expect(banner.getAttribute("data-slot")).toBe("alert");
  expect(banner.className).toContain("mt-2");
  expect(banner.textContent).toContain("Reconnect storage.");
});
