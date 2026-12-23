// @vitest-environment jsdom
import { expect, test } from "vitest";
import { installJsdomObservers, installSynchronousAnimationFrame } from "./jsdom-observers.ts";

test("installs ResizeObserver, IntersectionObserver, scrollIntoView, matchMedia and animation frames in jsdom", () => {
  installJsdomObservers();
  expect(typeof globalThis.ResizeObserver).toBe("function");
  expect(typeof globalThis.IntersectionObserver).toBe("function");
  expect(typeof Element.prototype.scrollIntoView).toBe("function");
  expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);
  installSynchronousAnimationFrame();
  const frames: number[] = [];
  requestAnimationFrame((timestamp) => frames.push(timestamp));
  requestAnimationFrame((timestamp) => frames.push(timestamp));
  expect(frames).toEqual([50, 100]);
  expect(typeof cancelAnimationFrame).toBe("function");
});
