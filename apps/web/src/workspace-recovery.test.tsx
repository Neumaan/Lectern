// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("workspace settings recovery hides raw error details and lets the user retry", async () => {
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  const { SettingsRecovery } = await import("./workspace-recovery.tsx");
  const copy = defaultPublicContent.copy;
  const retry = vi.fn();
  render(<SettingsRecovery error={new Error("provider detail")} copy={copy} onRetry={retry} />);
  expect(screen.getByRole("alert").textContent).toContain(copy.settingsFallbackMessage);
  expect(screen.queryByText("provider detail")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(retry).toHaveBeenCalledTimes(1);
}, 30_000);
