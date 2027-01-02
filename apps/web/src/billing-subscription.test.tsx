// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { expect, test, vi } from "vitest";

vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
vi.stubGlobal("__THEME_COOKIE_MAX_AGE_SECONDS__", 600);
vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);

test("keptActionsText formats configured kept actions and returns empty string when none remain", async () => {
  const { keptActionsText } = await import("./billing-subscription.tsx");
  const { copy } = defaultPublicContent;
  expect(keptActionsText(copy, [])).toBe("");
  expect(keptActionsText(copy, ["view", "delete"])).toBe(
    "Without paid access, you can still: view decks, delete decks.",
  );
  expect(keptActionsText(copy, ["view", "delete", "revoke"])).toBe(
    "Without paid access, you can still: view decks, delete decks, revoke guest links.",
  );
}, 30_000);
