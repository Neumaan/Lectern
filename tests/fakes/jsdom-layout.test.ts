// @vitest-environment jsdom
import { expect, test } from "vitest";
import { installOffsetWidthStub, installSlideLayoutStub } from "./jsdom-layout.ts";

test("installs a fixed jsdom offsetWidth and restores the original descriptor", () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const restore = installOffsetWidthStub(1000);
  const element = document.createElement("div");
  expect(element.offsetWidth).toBe(1000);
  restore();
  expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")).toEqual(original);
});

test("positions sibling elements at successive offsets and restores both descriptors", () => {
  const originalWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  const originalLeft = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetLeft");
  const restore = installSlideLayoutStub(1000);
  const track = document.createElement("div");
  const first = document.createElement("div");
  const second = document.createElement("div");
  track.append(first, second);
  expect(first.offsetLeft).toBe(0);
  expect(second.offsetLeft).toBe(1000);
  expect(second.offsetWidth).toBe(1000);
  restore();
  expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")).toEqual(originalWidth);
  expect(Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetLeft")).toEqual(originalLeft);
});
