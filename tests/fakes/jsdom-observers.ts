class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

export function installSynchronousAnimationFrame(): void {
  let timestamp = 0;
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    value: (callback: FrameRequestCallback) => {
      timestamp += 50;
      callback(timestamp);
      return timestamp;
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "cancelAnimationFrame", {
    value() {},
    configurable: true,
    writable: true,
  });
}

/** jsdom has no Web Animations. This one never finishes, so nothing may wait for it. */
export function installElementAnimate(): void {
  Object.defineProperty(Element.prototype, "animate", {
    value: () => ({ cancel() {}, pause() {} }),
    configurable: true,
    writable: true,
  });
}

const phoneMedia = new Set(["(max-width: 640px)", "(pointer: coarse)", "(any-pointer: coarse)", "(hover: none)"]);

/** Answers media queries as a small touch screen does. Call the result to go back to a desktop. */
export function installPhoneMedia(): () => void {
  const desktop = window.matchMedia;
  window.matchMedia = (query) =>
    Object.defineProperty(desktop(query), "matches", {
      value: query.split(" and ").every((part) => phoneMedia.has(part)),
    });
  return () => {
    window.matchMedia = desktop;
  };
}

export function installJsdomObservers(): void {
  if (typeof globalThis.ResizeObserver === "undefined") {
    Object.defineProperty(globalThis, "ResizeObserver", {
      value: NoopObserver,
      configurable: true,
      writable: true,
    });
  }
  if (typeof globalThis.IntersectionObserver === "undefined") {
    Object.defineProperty(globalThis, "IntersectionObserver", {
      value: NoopObserver,
      configurable: true,
      writable: true,
    });
  }
  if (typeof Element !== "undefined" && typeof Element.prototype.scrollIntoView !== "function") {
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      value() {},
      configurable: true,
      writable: true,
    });
  }
  if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
    Object.defineProperty(window, "matchMedia", {
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => false,
      }),
      configurable: true,
      writable: true,
    });
  }
}
