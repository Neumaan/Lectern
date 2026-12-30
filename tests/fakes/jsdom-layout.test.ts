// @vitest-environment jsdom
import { expect, test } from "vitest";
import { installOffsetWidthStub } from "./jsdom-layout.ts";

test("installs a fixed jsdom offsetWidth and restores the original descriptor", () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const restore = installOffsetWidthStub(1000);
  const element = document.createElement("div");
  expect(element.offsetWidth).toBe(1000);
  restore();
  expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")).toEqual(original);
});
