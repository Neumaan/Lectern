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
