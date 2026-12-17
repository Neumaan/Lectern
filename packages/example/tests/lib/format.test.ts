import { expect, test } from "vitest";
import { formatByteSize } from "../../index.ts";

test("rejects sizes that cannot represent a whole byte count", () => {
  expect(() => formatByteSize(-1)).toThrow(RangeError);
  expect(() => formatByteSize(1.5)).toThrow(RangeError);
  expect(() => formatByteSize(Number.NaN)).toThrow(RangeError);
});
