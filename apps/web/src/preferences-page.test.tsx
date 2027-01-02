// @vitest-environment jsdom
import { defaultDeckLanguages, defaultLocalization, defaultPublicContent, THEME_COOKIE_NAME } from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  expectRateLimitedAlert,
  expectSessionExpiredAlert,
  setupPageHarness,
  rpcJson,
  validationErrorRpc,
} from "./tests/page-helpers.ts";
import { parseThemeCookie } from "./theme-preference.ts";

const harness = setupPageHarness(async () => (await import("./preferences-page.tsx")).PreferencesPage);

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
});

const defaultPrefs = {
  theme: "light" as const,
  deckLanguage: "en-US",
  deckLanguages: defaultDeckLanguages,
  regionalLocale: "en-US",
  timeZone: "UTC",
  personalInstructions: "",
  personalInstructionsMaxLength: 2_000,
};

test("offers deck languages from the saved-preferences response", async () => {
  harness.respondWith(() =>
    rpcJson({
      ...defaultPrefs,
      deckLanguages: { offered: ["en-US", "en-GB"], fallback: "en-US" },
    }),
  );
  renderPreferences();
  const select = await screen.findByLabelText<HTMLSelectElement>(defaultPublicContent.copy.deckLanguageLabel);
  expect(Array.from(select.options, (option) => option.value)).toEqual(["en-US", "en-GB"]);
});

function renderPreferences() {
  const Page = harness.state.page;
  return render(<Page />);
}

function preferencesUpdateBody(patch: Record<string, string>) {
  return JSON.stringify({
    json: {
      browserLanguage: navigator.language,
      browserLocale: navigator.language,
      browserTimeZone: Intl.DateTimeFormat(defaultLocalization.locale).resolvedOptions().timeZone,
      ...patch,
    },
  });
}

test("loads saved theme, mirrors cookie, saves updates and uses published copy", async () => {
  const custom = {
    ...defaultPublicContent,
    copy: {
      ...defaultPublicContent.copy,
      preferencesHeading: "Display settings",
      themeLabel: "Color mode",
      themeDarkLabel: "Night",
      savePreferencesLabel: "Apply",
      preferencesSavedMessage: "Changes saved",
    },
  };
  const updates = recordPreferenceUpdates({ theme: "dark" }, custom);
  renderPreferences();
  const darkRadio = await screen.findByRole("radio", { name: "Night" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Display settings");
  expect([document.documentElement.dataset["theme"], parseThemeCookie(document.cookie)]).toEqual([
    "light",
    "light",
  ]);
  fireEvent.click(darkRadio);
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Changes saved"));
  expect(updates).toEqual([preferencesUpdateBody({ theme: "dark" })]);
  expect([document.documentElement.dataset["theme"], parseThemeCookie(document.cookie)]).toEqual(["dark", "dark"]);
});

test("formats preview date and number, saves regional formatting and rejects invalid values", async () => {
  const updates = recordPreferenceUpdates({ regionalLocale: "de-DE", timeZone: "Asia/Tokyo" });
  renderPreferences();
  const localeInput = await screen.findByLabelText<HTMLInputElement>(
    defaultPublicContent.copy.regionalLocaleLabel,
  );
  const tzInput = screen.getByLabelText<HTMLInputElement>(defaultPublicContent.copy.timeZoneLabel);
  expect(screen.getByTestId("preferences-preview-number").textContent).toBe("12,345.67");
  fireEvent.change(localeInput, { target: { value: "de-DE" } });
  fireEvent.change(tzInput, { target: { value: "Mars/Olympus" } });
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.regionalFormatErrorMessage),
  );
  expect(updates).toEqual([]);
  fireEvent.change(tzInput, { target: { value: "Asia/Tokyo" } });
  expect(screen.getByTestId("preferences-preview-number").textContent).toBe("12.345,67");
  expect(screen.getByTestId("preferences-preview-date").textContent).toContain("21:30");
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved"));
  expect(updates).toEqual([preferencesUpdateBody({ regionalLocale: "de-DE", timeZone: "Asia/Tokyo" })]);
});

test("shows live character count, saves personal instructions and blocks over-limit input", async () => {
  const updates: string[] = [];
  const loaded = { ...defaultPrefs, personalInstructions: "Be brief.", personalInstructionsMaxLength: 200 };
  harness.respondWith(async (req) => {
    if (req.url.endsWith("/preferences/get")) return rpcJson(loaded);
    updates.push(await req.text());
    return rpcJson({ ...loaded, personalInstructions: "Keep bullet points short." });
  });
  renderPreferences();
  const textarea = await screen.findByLabelText<HTMLTextAreaElement>(
    defaultPublicContent.copy.personalInstructionsLabel,
  );
  expect([textarea.value, screen.getByText("9 / 200").textContent]).toEqual(["Be brief.", "9 / 200"]);
  fireEvent.change(textarea, { target: { value: "x".repeat(201) } });
  expect([textarea.getAttribute("aria-invalid"), textarea.getAttribute("aria-errormessage")]).toEqual([
    "true",
    "personal-instructions-error",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Personal instructions must be 200 characters or fewer."),
  );
  expect(updates).toEqual([]);
  fireEvent.change(textarea, { target: { value: "Keep bullet points short." } });
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved"));
  expect(updates).toEqual([preferencesUpdateBody({ personalInstructions: "Keep bullet points short." })]);
});

test("names a field the API refused in published copy and keeps cookie unchanged on save failure", async () => {
  harness.respondWith((req) =>
    req.url.endsWith("/preferences/get")
      ? rpcJson(defaultPrefs)
      : validationErrorRpc("personalInstructions", { code: "too_long", limit: 120 }, "req-pi-1"),
  );
  renderPreferences();
  const textarea = await screen.findByLabelText<HTMLTextAreaElement>(
    defaultPublicContent.copy.personalInstructionsLabel,
  );
  fireEvent.change(textarea, { target: { value: "Use clear headlines." } });
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Personal instructions must be 120 characters or fewer."),
  );
  expect([textarea.value, parseThemeCookie(document.cookie)]).toEqual(["Use clear headlines.", "light"]);
});

test("renders SessionExpired on 401 and RateLimitNotice on 429 during load", async () => {
  harness.respondWith(() => rpcJson({ code: "UNAUTHORIZED", message: "Authentication required." }, 401));
  const view = renderPreferences();
  await waitFor(() => expectSessionExpiredAlert(screen.getByRole("alert")));
  view.unmount();
  harness.state.client.queryClient.clear();

  let reads = 0;
  harness.respondWith(() => {
    reads += 1;
    return reads === 1
      ? new Response(JSON.stringify({ code: "RATE_LIMITED", message: "Slow down." }), {
          status: 429,
          headers: { "content-type": "application/json" },
        })
      : rpcJson({ ...defaultPrefs, theme: "system" });
  });
  renderPreferences();
  await waitFor(() => expectRateLimitedAlert(screen.getByRole("alert")));
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.retryLabel }));
  expect((await screen.findByRole("radio", { name: "System" })).getAttribute("aria-checked")).toBe("true");
  expect(reads).toBe(2);
});

test("renders RateLimitNotice on 429 during save and keeps draft", async () => {
  harness.respondWith((req) =>
    req.url.endsWith("/preferences/get")
      ? rpcJson(defaultPrefs)
      : new Response(JSON.stringify({ code: "RATE_LIMITED", message: "Slow down." }), {
          status: 429,
          headers: { "content-type": "application/json" },
        }),
  );
  renderPreferences();
  const darkRadio = await screen.findByRole("radio", { name: "Dark" });
  fireEvent.click(darkRadio);
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() => expectRateLimitedAlert(screen.getByRole("alert")));
  expect(darkRadio.getAttribute("aria-checked")).toBe("true");
});

function recordPreferenceUpdates(
  change: { theme: "dark" } | { regionalLocale: string; timeZone: string },
  custom = defaultPublicContent,
) {
  const updates: string[] = [];
  harness.respondWith(async (req) => {
    if (req.url.endsWith("/preferences/get")) return rpcJson(defaultPrefs);
    updates.push(await req.text());
    return rpcJson({ ...defaultPrefs, ...change });
  }, custom);
  return updates;
}
