// @vitest-environment jsdom
import { expect, test } from "vitest";
import {
  installElementAnimate,
  installJsdomObservers,
  installPhoneMedia,
  installSynchronousAnimationFrame,
} from "./jsdom-observers.ts";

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

test("answers media queries as a phone until restored", () => {
  const restore = installPhoneMedia();
  const matches = (query: string) => window.matchMedia(query).matches;
  expect(matches("(max-width: 640px) and (pointer: coarse)")).toBe(true);
  expect(matches("(pointer: coarse) and (prefers-reduced-motion: reduce)")).toBe(false);
  restore();
  expect(matches("(pointer: coarse)")).toBe(false);
});

test("gives elements an animation that can be paused and cancelled", () => {
  installElementAnimate();
  const animation = document.createElement("div").animate([], 100);
  expect([typeof animation.pause, typeof animation.cancel]).toEqual(["function", "function"]);
});
