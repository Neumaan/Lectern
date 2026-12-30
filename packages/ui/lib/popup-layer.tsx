import { supportsTopLayer } from "@ui-sdk/core";
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode } from "react";

const PopupLayerContext = createContext<HTMLElement | null>(null);

/** Lets a Base UI portal draw above the drawer it is used in, instead of behind it in the page. */
export function layeredPortal<Props extends object>(Portal: ComponentType<Props>) {
  return function LayeredPortal(props: Props) {
    const layer = useContext(PopupLayerContext);
    return <Portal {...(layer && { container: layer })} {...props} />;
  };
}

/** Joins the browser's top layer, above everything already open, while a popup is drawn into it. */
export function PopupLayer({ children, id }: { children: ReactNode; id: string }) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!layer || !supportsTopLayer()) return undefined;
    layer.setAttribute("popover", "manual");
    const observer = new MutationObserver(() => {
      if (layer.hasChildNodes() !== layer.matches(":popover-open")) layer.togglePopover();
    });
    observer.observe(layer, { childList: true });
    return () => observer.disconnect();
  }, [layer]);
  return (
    <PopupLayerContext.Provider value={layer}>
      {children}
      {/* It fills the screen because popups take their width from it, and lets presses through to the drawer. */}
      <div
        className="pointer-events-none fixed inset-0 m-0 size-full max-h-none max-w-none overflow-visible border-0 bg-transparent p-0 *:pointer-events-auto"
        id={id}
        ref={setLayer}
      />
    </PopupLayerContext.Provider>
  );
}
