import { expect, test } from "vitest";
import { copyOverridesSchema, defaultPublicContent, publicCopySchema } from "../../index.ts";

function issues(copy: Record<string, string>) {
  const parsed = copyOverridesSchema.safeParse(copy);
  return parsed.success
    ? []
    : parsed.error.issues.map(
        ({ path, code, message }) => `${path.join(".")}: ${code === "custom" ? message : code}`,
      );
}

test("publishes the default copy as plain text and rejects keys the schema does not name", () => {
  expect(publicCopySchema.parse(defaultPublicContent.copy)).toEqual(defaultPublicContent.copy);
  const extra = publicCopySchema.safeParse({ ...defaultPublicContent.copy, bannerHtml: "Sale" });
  expect(extra.success ? [] : extra.error.issues.map(({ code }) => code)).toEqual(["unrecognized_keys"]);
});

test("trims copy and bounds it to one to max characters without markup", () => {
  expect(copyOverridesSchema.parse({ homeTitle: "  Studio Home  " })).toEqual({ homeTitle: "Studio Home" });
  expect(copyOverridesSchema.parse({ homeTitle: "a".repeat(80) }).homeTitle).toHaveLength(80);
  expect(issues({ homeTitle: "a".repeat(81) })).toEqual(["homeTitle: too_big"]);
  expect(issues({ reloadLabel: "   " })).toEqual(["reloadLabel: too_small", "reloadLabel: invalid_format"]);
  expect(issues({ homeLead: "Read <b>this</b>" })).toEqual(["homeLead: invalid_format"]);
  expect(issues({ homeLead: "1 > 0" })).toEqual(["homeLead: invalid_format"]);
  expect(issues({ homeLead: 'Fast & friendly — "quoted" copy.' })).toEqual([]);
});

test.each([
  ["titleTemplate", "{heading}", []],
  ["titleTemplate", "{heading} · {appName}", []],
  ["titleTemplate", "{appName}", ["titleTemplate: Use the placeholders {heading}, {appName} only."]],
  ["titleTemplate", "{heading} {user}", ["titleTemplate: Use the placeholders {heading}, {appName} only."]],
  ["personalInstructionsCounter", "{count} of {max}", []],
  [
    "personalInstructionsCounter",
    "{count} used",
    ["personalInstructionsCounter: Use the placeholders {count}, {max} only."],
  ],
  ["staffConsoleRolledBackMessage", "Restored v{sourceVersion} as v{version}.", []],
  [
    "staffConsoleRolledBackMessage",
    "Restored as v{version}.",
    ["staffConsoleRolledBackMessage: Use the placeholders {sourceVersion}, {version} only."],
  ],
])("%s %j needs every required placeholder and allows only declared ones", (key, text, expected) => {
  expect(issues({ [key]: text })).toEqual(expected);
});

test("keeps the length and markup limits on template copy", () => {
  expect(issues({ personalInstructionsCounter: `{count}/{max}${"x".repeat(27)}` })).toEqual([]);
  expect(issues({ personalInstructionsCounter: `{count}/{max}${"x".repeat(28)}` })).toEqual([
    "personalInstructionsCounter: too_big",
  ]);
  expect(issues({ displayNameTooLongMessage: "<i>{max}</i>" })).toEqual([
    "displayNameTooLongMessage: invalid_format",
  ]);
});
