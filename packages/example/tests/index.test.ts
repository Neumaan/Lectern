import { expect, test } from "vitest";
import { formatByteSize } from "../index.ts";

test("formats bytes in binary units without fixed trailing zeros", () => {
  expect(formatByteSize(0)).toBe("0 B");
  expect(formatByteSize(1024)).toBe("1 KiB");
  expect(formatByteSize(1572864)).toBe("1.5 MiB");
});
