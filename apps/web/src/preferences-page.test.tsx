// @vitest-environment jsdom
import { defaultFeatures, defaultLocalization, defaultPublicContent } from "@acme/config";
import { screen, waitFor } from "@testing-library/dom";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import { THEME_COOKIE_NAME, readThemeCookie } from "./theme-preference.ts";
import type { PreferencesPage as PreferencesPageComponent } from "./preferences-page.tsx";
import type { workspaceClient as WorkspaceClient } from "./workspace-client.ts";

const fetchHarness = createFetchHarness();
let PreferencesPage: typeof PreferencesPageComponent;
let workspaceClient: typeof WorkspaceClient;

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  fetchHarness.install();
  ({ PreferencesPage } = await import("./preferences-page.tsx"));
  ({ workspaceClient } = await import("./workspace-client.ts"));
}, 30_000);

afterEach(() => {
  cleanup();
  workspaceClient.queryClient.clear();
  fetchHarness.reset();
  document.documentElement.removeAttribute("data-theme");
  document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
});

afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

function shellResponse(url: string, content = defaultPublicContent) {
  if (url.includes("/workspace/content")) return jsonResponse({ json: content });
  if (url.includes("/workspace/features")) return jsonResponse({ json: defaultFeatures });
  if (url.includes("/workspace/localization")) return jsonResponse({ json: defaultLocalization });
  if (url.includes("/workspace/bootstrap"))
    return jsonResponse({ json: { appName: "Lectern", artifactTypes: [] } });
  return undefined;
}

const defaultPreferences = {
  theme: "light" as const,
  deckLanguage: "en-US",
  regionalLocale: "en-US",
  timeZone: "UTC",
  personalInstructions: "",
  personalInstructionsMaxLength: 2_000,
};

test("loads the saved theme, mirrors it to the cookie, saves updates and uses published copy", async () => {
  const customContent = {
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
  const updates: string[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url, customContent);
    if (meta) return meta;
    if (request.url.endsWith("/private/rpc/account/preferences/get")) {
      return jsonResponse({ json: defaultPreferences });
    }
    if (request.url.endsWith("/private/rpc/account/preferences/update")) {
      updates.push(await request.text());
      return jsonResponse({ json: { ...defaultPreferences, theme: "dark" } });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<PreferencesPage />);
  const darkRadio = await screen.findByRole("radio", { name: "Night" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Display settings");
  expect(screen.getByRole("group", { name: "Color mode" })).not.toBeNull();
  expect(document.documentElement.dataset["theme"]).toBe("light");
  expect(readThemeCookie(document.cookie)).toBe("light");
  expect(screen.getByRole("radio", { name: "Light" }).getAttribute("aria-checked")).toBe("true");

  fireEvent.click(darkRadio);
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Changes saved"));
  expect(updates).toEqual([JSON.stringify({ json: { theme: "dark" } })]);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(readThemeCookie(document.cookie)).toBe("dark");
});

test("formats preview date and number, saves regional formatting and rejects invalid values", async () => {
  const updates: string[] = [];
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url);
    if (meta) return meta;
    if (request.url.endsWith("/private/rpc/account/preferences/get")) {
      return jsonResponse({ json: defaultPreferences });
    }
    if (request.url.endsWith("/private/rpc/account/preferences/update")) {
      updates.push(await request.text());
      return jsonResponse({
        json: { ...defaultPreferences, regionalLocale: "de-DE", timeZone: "Asia/Tokyo" },
      });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<PreferencesPage />);
  const localeInput = await screen.findByLabelText<HTMLInputElement>(
    defaultPublicContent.copy.regionalLocaleLabel,
  );
  const timeZoneInput = screen.getByLabelText<HTMLInputElement>(defaultPublicContent.copy.timeZoneLabel);
  expect(screen.getByTestId("preferences-preview-number").textContent).toBe("12,345.67");
  expect(screen.getByTestId("preferences-preview-date").textContent).toContain("12:30");

  fireEvent.change(localeInput, { target: { value: "de-DE" } });
  fireEvent.change(timeZoneInput, { target: { value: "Mars/Olympus" } });
  expect(screen.getByText(defaultPublicContent.copy.regionalFormatErrorMessage)).not.toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.regionalFormatErrorMessage),
  );
  expect(updates).toEqual([]);
  expect(localeInput.value).toBe("de-DE");
  expect(timeZoneInput.value).toBe("Mars/Olympus");

  fireEvent.change(timeZoneInput, { target: { value: "Asia/Tokyo" } });
  expect(screen.getByTestId("preferences-preview-number").textContent).toBe("12.345,67");
  expect(screen.getByTestId("preferences-preview-date").textContent).toContain("21:30");

  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved"));
  expect(updates).toEqual([JSON.stringify({ json: { regionalLocale: "de-DE", timeZone: "Asia/Tokyo" } })]);
});

test("shows a live character count, saves personal instructions and blocks input over the limit", async () => {
  const updates: string[] = [];
  const loaded = { ...defaultPreferences, personalInstructions: "Be brief.", personalInstructionsMaxLength: 200 };
  fetchHarness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    const meta = shellResponse(request.url);
    if (meta) return meta;
    if (request.url.endsWith("/private/rpc/account/preferences/get")) {
      return jsonResponse({ json: loaded });
    }
    if (request.url.endsWith("/private/rpc/account/preferences/update")) {
      const body = await request.text();
      updates.push(body);
      return jsonResponse({
        json: { ...loaded, personalInstructions: "Keep bullet points short." },
      });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<PreferencesPage />);
  const textarea = await screen.findByLabelText<HTMLTextAreaElement>(
    defaultPublicContent.copy.personalInstructionsLabel,
  );
  expect(textarea.value).toBe("Be brief.");
  expect(screen.getByText("9 / 200")).not.toBeNull();
  expect(textarea.getAttribute("aria-invalid")).toBe("false");

  const tooLong = "x".repeat(201);
  fireEvent.change(textarea, { target: { value: tooLong } });
  expect(screen.getByText("201 / 200")).not.toBeNull();
  expect(textarea.getAttribute("aria-invalid")).toBe("true");
  expect(textarea.getAttribute("aria-errormessage")).toBe("personal-instructions-error");
  expect(textarea.getAttribute("aria-describedby")).toContain("personal-instructions-error");
  expect(screen.getByText("Personal instructions must be 200 characters or fewer.")).not.toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Personal instructions must be 200 characters or fewer."),
  );
  expect(updates).toEqual([]);
  expect(textarea.value).toBe(tooLong);

  fireEvent.change(textarea, { target: { value: "Keep bullet points short." } });
  expect(screen.getByText("25 / 200")).not.toBeNull();
  expect(textarea.getAttribute("aria-invalid")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved"));
  expect(updates).toEqual([JSON.stringify({ json: { personalInstructions: "Keep bullet points short." } })]);
});

test("displays server validation error naming the limit and keeps the entered instructions", async () => {
  const serverMessage = "Personal instructions must be 200 characters or fewer.";
  fetchHarness.respondWith((input) => {
    const url = input instanceof Request ? input.url : String(input);
    const meta = shellResponse(url);
    if (meta) return meta;
    if (url.endsWith("/private/rpc/account/preferences/get")) {
      return jsonResponse({ json: defaultPreferences });
    }
    if (url.endsWith("/private/rpc/account/preferences/update")) {
      return jsonResponse(
        {
          json: {
            defined: true,
            code: "BAD_REQUEST",
            status: 400,
            message: "Check the highlighted fields and try again.",
            data: {
              code: "VALIDATION_ERROR",
              message: "Check the highlighted fields and try again.",
              requestId: "req-pi-1",
              issues: [{ path: "personalInstructions", message: serverMessage }],
            },
          },
        },
        400,
      );
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<PreferencesPage />);
  const textarea = await screen.findByLabelText<HTMLTextAreaElement>(
    defaultPublicContent.copy.personalInstructionsLabel,
  );
  const draft = "Use clear headlines.";
  fireEvent.change(textarea, { target: { value: draft } });
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(serverMessage));
  expect(textarea.value).toBe(draft);
});

test("keeps the selected input and leaves the cookie unchanged when saving fails", async () => {
  fetchHarness.respondWith((input) => {
    const url = input instanceof Request ? input.url : String(input);
    const meta = shellResponse(url);
    if (meta) return meta;
    if (url.endsWith("/private/rpc/account/preferences/get")) {
      return jsonResponse({ json: defaultPreferences });
    }
    if (url.endsWith("/private/rpc/account/preferences/update")) {
      return new Response("boom", { status: 500 });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<PreferencesPage />);
  const darkRadio = await screen.findByRole("radio", { name: "Dark" });
  const localeInput = screen.getByLabelText<HTMLInputElement>(defaultPublicContent.copy.regionalLocaleLabel);
  fireEvent.click(darkRadio);
  fireEvent.change(localeInput, { target: { value: "fr-FR" } });
  fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.preferencesSaveErrorMessage),
  );
  expect(darkRadio.getAttribute("aria-checked")).toBe("true");
  expect(localeInput.value).toBe("fr-FR");
  expect(document.documentElement.dataset["theme"]).toBe("light");
  expect(readThemeCookie(document.cookie)).toBe("light");
});

test("shows a load error and retries successfully", async () => {
  let reads = 0;
  fetchHarness.respondWith((input) => {
    const url = input instanceof Request ? input.url : String(input);
    const meta = shellResponse(url);
    if (meta) return meta;
    if (url.endsWith("/private/rpc/account/preferences/get")) {
      reads += 1;
      return reads === 1
        ? new Response("down", { status: 503 })
        : jsonResponse({ json: { ...defaultPreferences, theme: "system" } });
    }
    return new Response("unexpected", { status: 404 });
  });

  render(<PreferencesPage />);
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(defaultPublicContent.copy.preferencesLoadErrorMessage),
  );
  fireEvent.click(screen.getByRole("button", { name: defaultPublicContent.copy.retryLabel }));
  const systemRadio = await screen.findByRole("radio", { name: "System" });
  expect(systemRadio.getAttribute("aria-checked")).toBe("true");
  expect(reads).toBe(2);
});
