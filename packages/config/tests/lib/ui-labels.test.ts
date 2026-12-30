import { expect, test } from "vitest";
import { defaultPublicContent, formatCopy, mergePublicContent } from "../../index.ts";

test("publishes the UI kit's empty states, search prompt and carousel roles and calendar navigation as labels", () => {
  const labels = defaultPublicContent.uiLabels;
  expect(labels.searchCommands).toBe("Search commands...");
  expect(labels.noCommands).toBe("No commands found.");
  expect(labels.noMatches).toBe("No matches found.");
  expect(labels.carousel).toBe("carousel");
  expect(labels.slide).toBe("slide");
  expect(labels.calendarNavigation).toBe("Navigation bar");
  expect(labels.previousMonth).toBe("Go to the Previous Month");
  expect(labels.nextMonth).toBe("Go to the Next Month");
  expect(labels.sidebar).toBe("Sidebar");
});

test("fills the UI kit's templated labels from their tokens", () => {
  const labels = defaultPublicContent.uiLabels;
  expect(formatCopy(labels.removeItem, { name: "brief.pdf" })).toBe("Remove brief.pdf");
  expect(formatCopy(labels.messageFrom, { sender: "Asha" })).toBe("Message from Asha");
  expect(formatCopy(labels.selectRow, { row: "3" })).toBe("Select row 3");
  expect(formatCopy(labels.pageOfTotal, { page: 2, totalPages: 5 })).toBe("Page 2 of 5");
  expect(formatCopy(labels.slidePosition, { position: 2, total: 5 })).toBe("2 of 5");
  expect(formatCopy(labels.sliderThumb, { index: 2 })).toBe("Thumb 2");
  expect(formatCopy(labels.labelledSliderThumb, { label: "Range", index: 2 })).toBe("Range thumb 2");
  expect(formatCopy(labels.otpDigit, { index: 3 })).toBe("Digit 3");
  expect(formatCopy(labels.labelledOtpDigit, { label: "Code", index: 3 })).toBe("Code, digit 3");
});

test("rejects a templated UI label that drops or adds a token", () => {
  expect(
    mergePublicContent({ uiLabels: { pageOfTotal: "Seite {page} von {totalPages}" } }).uiLabels.pageOfTotal,
  ).toBe("Seite {page} von {totalPages}");
  expect(() => mergePublicContent({ uiLabels: { pageOfTotal: "Page {page}" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { removeItem: "Remove" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { messageFrom: "From {sender} at {time}" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { selectRow: "Select this row" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { slidePosition: "Slide {position}" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { sliderThumb: "Thumb" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { labelledSliderThumb: "Thumb {index}" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { otpDigit: "Digit {index} of {label}" } })).toThrow();
  expect(() => mergePublicContent({ uiLabels: { labelledOtpDigit: "{label} digit" } })).toThrow();
});
