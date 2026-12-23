// @vitest-environment jsdom
import { expect, test } from "vitest";
import { installLoadedImageStub } from "./jsdom-image.ts";

test("installs a browser Image stub that reports loaded dimensions and restores it", () => {
  const original = window.Image;
  const restore = installLoadedImageStub(120);
  const image = new window.Image();
  expect(image.complete).toBe(true);
  expect(image.naturalWidth).toBe(120);
  expect(image.naturalHeight).toBe(120);
  expect(typeof image.onload).toBe("object");
  restore();
  expect(window.Image).toBe(original);
});
