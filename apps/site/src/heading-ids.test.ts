import { expect, test } from "vitest";
import { headingIds } from "./heading-ids.ts";

test("slugs headings the way Starlight slugs Markdown headings", () => {
  expect(headingIds(["Open the workspace", "Find your way back"])).toEqual([
    "open-the-workspace",
    "find-your-way-back",
  ]);
});

test("drops punctuation and keeps letters, combining marks and digits in any script", () => {
  expect(headingIds(["What’s new in 2.0?", "कार्यक्षेत्र खोलें", "Ünïcödé — Straße"])).toEqual([
    "whats-new-in-20",
    "कार्यक्षेत्र-खोलें",
    "ünïcödé--straße",
  ]);
});

test("numbers repeated headings so every id on the page is unique", () => {
  expect(headingIds(["Help", "Help", "help-1", "Help"])).toEqual(["help", "help-1", "help-1-1", "help-2"]);
});
