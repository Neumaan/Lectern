// @vitest-environment jsdom
import { defaultLocalization, defaultPublicContent, formatCopy, type ThemeMode } from "@acme/config";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { setupPageHarness } from "./tests/page-helpers.ts";

const copy = defaultPublicContent.copy;

const harness = setupPageHarness(() => import("./preferences-fields.tsx"));
const fields = () => harness.state.page;

function renderPreview(timeZone: string) {
  const { FormattingPreview } = fields();
  render(
    <FormattingPreview
      copy={copy}
      localization={defaultLocalization}
      regionalLocale="en-IN"
      timeZone={timeZone}
    />,
  );
  return screen.getByRole("region", { name: copy.formattingPreviewLabel });
}

test("previews the sample date and number in the chosen locale and time zone", () => {
  const preview = renderPreview("Asia/Kolkata");
  expect(screen.getByTestId("preferences-preview-number").textContent).toBe("12,345.67");
  expect(screen.getByTestId("preferences-preview-date").textContent).toContain("6:00");
  expect(preview.className).not.toContain("text-destructive");
});

test("replaces the preview with the regional format error for an unknown time zone", () => {
  const preview = renderPreview("Moon/Base");
  expect(preview.textContent).toBe(`${copy.formattingPreviewLabel}${copy.regionalFormatErrorMessage}`);
  expect(screen.queryByTestId("preferences-preview-date")).toBeNull();
  expect(preview.className).toContain("text-destructive");
});

function renderTheme(value: ThemeMode, disabled = false) {
  const { ThemeField } = fields();
  const chosen: ThemeMode[] = [];
  render(<ThemeField copy={copy} disabled={disabled} onChange={(theme) => chosen.push(theme)} value={value} />);
  return chosen;
}

test("offers system, light and dark themes and reports the one picked", () => {
  const chosen = renderTheme("system");
  expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-labelledby"))).toEqual([
    "theme-mode-system-label",
    "theme-mode-light-label",
    "theme-mode-dark-label",
  ]);
  expect(screen.getByRole("radio", { name: copy.themeSystemLabel }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("radio", { name: copy.themeDarkLabel }));
  expect(chosen).toEqual(["dark"]);
  expect(screen.getByRole("radiogroup").getAttribute("aria-describedby")).toBe("theme-mode-description");
});

test("locks every theme option while disabled", () => {
  const chosen = renderTheme("light", true);
  fireEvent.click(screen.getByRole("radio", { name: copy.themeDarkLabel }));
  expect(chosen).toEqual([]);
  expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-disabled"))).toEqual([
    "true",
    "true",
    "true",
  ]);
});

test("keeps a saved deck language that is no longer offered as a disabled choice", () => {
  const { DeckLanguageField } = fields();
  const picked: string[] = [];
  render(
    <DeckLanguageField
      copy={copy}
      disabled={false}
      onChange={(language) => picked.push(language)}
      options={["en-US", "fr-FR"]}
      value="pt-BR"
    />,
  );
  const select = screen.getByLabelText<HTMLSelectElement>(copy.deckLanguageLabel);
  expect(Array.from(select.options, (option) => [option.value, option.disabled])).toEqual([
    ["pt-BR", true],
    ["en-US", false],
    ["fr-FR", false],
  ]);
  fireEvent.change(select, { target: { value: "fr-FR" } });
  expect(picked).toEqual(["fr-FR"]);
});

test("marks a text setting invalid and passes each edit through", () => {
  const { TextSettingField } = fields();
  const edits: string[] = [];
  render(
    <TextSettingField
      description="IANA name"
      disabled={false}
      id="zone"
      invalid
      label="Zone"
      onChange={(value) => edits.push(value)}
      value="Moon/Base"
    />,
  );
  const input = screen.getByLabelText<HTMLInputElement>("Zone");
  expect([input.value, input.getAttribute("aria-invalid")]).toEqual(["Moon/Base", "true"]);
  fireEvent.change(input, { target: { value: "Europe/Paris" } });
  expect(edits).toEqual(["Europe/Paris"]);
});

function renderInstructions(value: string) {
  const { InstructionsField } = fields();
  const edits: string[] = [];
  render(
    <InstructionsField
      copy={copy}
      disabled={false}
      maxLength={5}
      onChange={(next) => edits.push(next)}
      value={value}
    />,
  );
  return { edits, textarea: screen.getByLabelText<HTMLTextAreaElement>(copy.personalInstructionsLabel) };
}

test("describes personal instructions by their counter until they pass the limit", () => {
  const { edits, textarea } = renderInstructions("Brief");
  expect([textarea.getAttribute("aria-describedby"), textarea.getAttribute("aria-invalid")]).toEqual([
    "personal-instructions-description personal-instructions-count",
    "false",
  ]);
  expect(screen.getByText(formatCopy(copy.personalInstructionsCounter, { count: 5, max: 5 })).id).toBe(
    "personal-instructions-count",
  );
  fireEvent.change(textarea, { target: { value: "Briefer" } });
  expect(edits).toEqual(["Briefer"]);
});

test("links the too-long error to personal instructions over the limit", () => {
  const { textarea } = renderInstructions("Longer");
  expect(textarea.getAttribute("aria-describedby")).toBe(
    "personal-instructions-description personal-instructions-count personal-instructions-error",
  );
  expect(document.getElementById("personal-instructions-error")?.textContent).toBe(
    formatCopy(copy.personalInstructionsTooLongMessage, { max: 5 }),
  );
  expect(screen.getByText(formatCopy(copy.personalInstructionsCounter, { count: 6, max: 5 })).className).toContain(
    "text-destructive",
  );
});
