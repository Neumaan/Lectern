import { expect, test } from "vitest";
import { mergeLocalization } from "@acme/config";
import { formatByteSize } from "../../index.ts";

test("rejects sizes that cannot represent a whole byte count", () => {
  for (const value of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => formatByteSize(value)).toThrow(new RangeError("Use a nonnegative whole byte count."));
  }
});

test("uses binary units, one decimal place, and never adds grouping separators", () => {
  expect(formatByteSize(0)).toBe("0 B");
  expect(formatByteSize(1023)).toBe("1023 B");
  expect(formatByteSize(1024)).toBe("1 KiB");
  expect(formatByteSize(1025)).toBe("1 KiB");
  expect(formatByteSize(1260)).toBe("1.2 KiB");
  expect(formatByteSize(1024 ** 2)).toBe("1 MiB");
  expect(formatByteSize(1024 ** 3)).toBe("1 GiB");
  expect(formatByteSize(1024 ** 4)).toBe("1 TiB");
  expect(formatByteSize(1024 ** 5)).toBe("1 PiB");
  expect(formatByteSize(1536 * 1024 ** 4)).toBe("1.5 PiB");
});

test("writes the number in the configured locale", () => {
  const german = mergeLocalization({ locale: "de-DE" });
  expect(formatByteSize(1260, german)).toBe("1,2 KiB");
  expect(formatByteSize(1536 * 1024 ** 4, mergeLocalization({ locale: "hi-IN-u-nu-deva" }))).toBe("१.५ PiB");
  expect(formatByteSize(1023, german)).toBe("1023 B");
});
