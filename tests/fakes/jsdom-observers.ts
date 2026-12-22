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
