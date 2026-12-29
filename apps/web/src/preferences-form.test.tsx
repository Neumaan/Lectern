// @vitest-environment jsdom
import { defaultDeckLanguages, defaultLocalization, defaultPublicContent, THEME_COOKIE_NAME } from "@acme/config";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { AccountPreferences, AccountPreferencesUpdate } from "./preferences-form.tsx";
import { setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(() => import("./preferences-form.tsx"));
const copy = defaultPublicContent.copy;

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
});

const initial: AccountPreferences = {
  theme: "system",
  deckLanguage: "en-US",
  deckLanguages: defaultDeckLanguages,
  regionalLocale: "en-US",
  timeZone: "UTC",
  personalInstructions: "Short slides.",
  personalInstructionsMaxLength: 500,
};

function renderForm(onSave: (update: AccountPreferencesUpdate) => Promise<AccountPreferences>) {
  const { PreferencesForm } = harness.state.page;
  render(
    <PreferencesForm
      copy={copy}
      initialPreferences={initial}
      localization={defaultLocalization}
      onSave={onSave}
    />,
  );
}

const saveButton = () => screen.getByRole("button", { name: copy.savePreferencesLabel });

test("sends only the changed fields with regional values trimmed, then saves from the stored values", async () => {
  const updates: AccountPreferencesUpdate[] = [];
  const stored = { ...initial, theme: "dark" as const, regionalLocale: "fr-FR" };
  renderForm((update) => {
    updates.push(update);
    return Promise.resolve(stored);
  });
  fireEvent.click(screen.getByRole("radio", { name: copy.themeDarkLabel }));
  fireEvent.change(screen.getByLabelText(copy.regionalLocaleLabel), { target: { value: "  fr-FR  " } });
  fireEvent.click(saveButton());
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.preferencesSavedMessage));
  const { client } = harness.state;
  expect(client.queryClient.getQueryData(["account", "preferences"])).toEqual(stored);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(screen.getByLabelText<HTMLInputElement>(copy.regionalLocaleLabel).value).toBe("fr-FR");
  fireEvent.click(saveButton());
  await waitFor(() => expect(updates).toHaveLength(2));
  expect(updates).toEqual([{ theme: "dark", regionalLocale: "fr-FR" }, {}]);
});

test("locks the form while a save is in flight and ignores repeated submits", async () => {
  const updates: AccountPreferencesUpdate[] = [];
  let finish: (stored: AccountPreferences) => void = () => undefined;
  renderForm((update) => {
    updates.push(update);
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const form = saveButton().closest("form");
  if (form === null) throw new Error("The save button is not inside a form.");
  await act(() => {
    fireEvent.submit(form);
    return Promise.resolve();
  });
  const pending = screen.getByRole("button", { name: copy.savingPreferencesLabel });
  fireEvent.submit(form);
  expect([pending.hasAttribute("disabled"), form.getAttribute("aria-busy"), updates]).toEqual([
    true,
    "true",
    [{}],
  ]);
  await act(() => {
    finish(initial);
    return Promise.resolve();
  });
  await waitFor(() => expect(saveButton().hasAttribute("disabled")).toBe(false));
  expect(form.getAttribute("aria-busy")).toBe("false");
});

test("keeps the draft after a failed save and retries the same update", async () => {
  const updates: AccountPreferencesUpdate[] = [];
  renderForm((update) => {
    updates.push(update);
    return updates.length === 1 ? Promise.reject(new Error("socket hang up")) : Promise.resolve(initial);
  });
  const textarea = screen.getByLabelText<HTMLTextAreaElement>(copy.personalInstructionsLabel);
  fireEvent.change(textarea, { target: { value: "Use one idea per slide." } });
  fireEvent.click(saveButton());
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(copy.preferencesSaveErrorMessage));
  expect(textarea.value).toBe("Use one idea per slide.");
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.preferencesSavedMessage));
  expect(updates).toEqual([
    { personalInstructions: "Use one idea per slide." },
    { personalInstructions: "Use one idea per slide." },
  ]);
});

test("names the personal-instructions problem of a rejected save in published copy", async () => {
  const issue = { path: "personalInstructions", message: "server text", code: "too_long", limit: 5 };
  const data = { code: "VALIDATION_ERROR", message: "Check the fields.", requestId: "req-9", issues: [issue] };
  renderForm(() => Promise.reject(Object.assign(new Error("Bad request"), { status: 400, data })));
  fireEvent.change(screen.getByLabelText(copy.personalInstructionsLabel), { target: { value: "See x.test" } });
  fireEvent.click(saveButton());
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("Personal instructions must be 5 characters or fewer."),
  );
});

test("clears a validation alert as soon as the customer edits a field", () => {
  const updates: AccountPreferencesUpdate[] = [];
  renderForm((update) => {
    updates.push(update);
    return Promise.resolve(initial);
  });
  const zone = screen.getByLabelText<HTMLInputElement>(copy.timeZoneLabel);
  fireEvent.change(zone, { target: { value: "Moon/Base" } });
  fireEvent.click(saveButton());
  expect([screen.getByRole("alert").textContent, zone.getAttribute("aria-invalid")]).toEqual([
    copy.regionalFormatErrorMessage,
    "true",
  ]);
  fireEvent.change(zone, { target: { value: "Europe/Paris" } });
  expect([screen.queryByRole("alert"), zone.getAttribute("aria-invalid"), updates]).toEqual([null, "false", []]);
});
