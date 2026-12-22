export function installOffsetWidthStub(width: number): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => width,
  });
  return () => {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", original);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
    }
  };
}

export function installSlideLayoutStub(width: number): () => void {
  const restoreWidth = installOffsetWidthStub(width);
  const originalLeft = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetLeft");
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
    configurable: true,
    get(this: HTMLElement) {
      const parent = this.parentElement;
      return parent ? Array.prototype.indexOf.call(parent.children, this) * width : 0;
    },
  });
  return () => {
    restoreWidth();
    if (originalLeft) {
      Object.defineProperty(HTMLElement.prototype, "offsetLeft", originalLeft);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "offsetLeft");
    }
  };
}
