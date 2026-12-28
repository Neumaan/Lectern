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

test("session-expired state renders published copy with a single sign-in-again link and detects 401 errors", async () => {
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  const { SessionExpired, isSessionExpiredError } = await import("./workspace-recovery.tsx");
  const copy = defaultPublicContent.copy;

  expect(isSessionExpiredError({ code: "UNAUTHORIZED", message: "Authentication required." })).toBe(true);
  expect(isSessionExpiredError({ status: 401 })).toBe(true);
  expect(isSessionExpiredError({ code: "FORBIDDEN", status: 403 })).toBe(false);
  expect(isSessionExpiredError(new Error("network down"))).toBe(false);
  expect(isSessionExpiredError(null)).toBe(false);

  render(<SessionExpired copy={copy} />);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain(copy.sessionExpiredHeading);
  expect(alert.textContent).toContain(copy.sessionExpiredBody);
  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(1);
  expect(links[0]?.textContent).toBe(copy.signInAgainLabel);
  expect(links[0]?.getAttribute("href")).toBe("/sign-in");
  expect(screen.queryAllByRole("button")).toEqual([]);
}, 30_000);

test("rate-limit notice renders published retry copy and detects 429 errors", async () => {
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  const { RateLimitNotice, isRateLimitedError } = await import("./workspace-recovery.tsx");
  const copy = defaultPublicContent.copy;
  const retry = vi.fn();

  expect(isRateLimitedError({ status: 429 })).toBe(true);
  expect(isRateLimitedError({ code: "RATE_LIMITED", message: "Too many requests." })).toBe(true);
  expect(
    isRateLimitedError({ data: { code: "RATE_LIMITED", message: "Too many requests.", requestId: "req-429" } }),
  ).toBe(true);
  expect(isRateLimitedError({ code: "UNAUTHORIZED", status: 401 })).toBe(false);
  expect(isRateLimitedError(new Error("network down"))).toBe(false);
  expect(isRateLimitedError(null)).toBe(false);

  render(<RateLimitNotice copy={copy} onRetry={retry} />);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain(copy.rateLimitedHeading);
  expect(alert.textContent).toContain(copy.rateLimitedBody);
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(retry).toHaveBeenCalledTimes(1);
}, 30_000);
