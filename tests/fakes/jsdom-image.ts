export function installLoadedImageStub(naturalWidth = 64): () => void {
  const original = window.Image;
  class LoadedImage {
    complete = true;
    naturalWidth = naturalWidth;
    naturalHeight = naturalWidth;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    crossOrigin: string | null = null;
    referrerPolicy = "";
    sizes = "";
    srcset = "";
    src = "";
  }
  Object.defineProperty(window, "Image", {
    value: LoadedImage,
    configurable: true,
    writable: true,
  });
  return () => {
    Object.defineProperty(window, "Image", {
      value: original,
      configurable: true,
      writable: true,
    });
  };
}
