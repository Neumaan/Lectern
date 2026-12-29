import * as DrawerPrimitive from "@ui-sdk/react/drawer";
import type { SnapPoint } from "@ui-sdk/react/drawer";
import {
  createContext,
  useContext,
  useId,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { OverlayFooter, OverlayHeader, modalDescriptionClass, modalTitleClass } from "./overlay-shared.tsx";
import { PopupLayer } from "./popup-layer.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass, modalBackdropClass } from "./utils.ts";

export { DrawerClose, DrawerTrigger } from "@ui-sdk/react/drawer";

// Source: https://ui-sdk.dev/docs/react/components/drawer#api-reference
export type DrawerDirection = "bottom" | "top" | "left" | "right";

const sheetClass =
  "flex shrink-0 flex-col overflow-y-auto border-border bg-popover p-6 text-popover-foreground outline-none";

// The first shadow continues the surface past the screen edge, so a drag beyond the largest height shows no gap.
const contentClassMap: Record<DrawerDirection, string> = {
  bottom:
    "mx-auto h-(--drawer-height,auto) max-h-[calc(var(--available-height,100dvh)-3rem)] w-full max-w-2xl rounded-t-lg border border-b-0 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_1.5rem_var(--popover),var(--shadow-lg)]",
  // Content gathers at the bottom, the part that stays on screen when a top drawer is small.
  top: "before:mt-auto mx-auto h-(--drawer-height,auto) max-h-[calc(var(--available-height,100dvh)-3rem)] w-full max-w-2xl rounded-b-lg border border-t-0 pt-[max(1.5rem,env(safe-area-inset-top))] shadow-[0_-1.5rem_var(--popover),var(--shadow-lg)]",
  left: "h-full w-80 max-w-full rounded-r-lg border-r pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[-1.5rem_0_var(--popover),var(--shadow-lg)]",
  right:
    "h-full w-80 max-w-full rounded-l-lg border-l pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[1.5rem_0_var(--popover),var(--shadow-lg)]",
};

type DrawerLayout = {
  direction: DrawerDirection;
  dimsPage: boolean;
  popupLayerId: string;
  snapPoints: readonly SnapPoint[];
};

const DrawerLayoutContext = createContext<DrawerLayout>({
  direction: "bottom",
  dimsPage: true,
  popupLayerId: "",
  snapPoints: [],
});

export function Drawer({
  direction = "bottom",
  persistentElements = [],
  ...props
}: Omit<ComponentProps<typeof DrawerPrimitive.Drawer>, "persistentElements" | "side"> & {
  direction?: DrawerDirection;
  persistentElements?: (Element | string)[];
}) {
  const { loading } = useUiLabels();
  const { modal = true, snapPoints = [] } = props;
  const popupLayerId = useId();
  return (
    <DrawerLayoutContext.Provider value={{ direction, dimsPage: modal === true, popupLayerId, snapPoints }}>
      <DrawerPrimitive.Drawer
        pendingAnnouncement={loading}
        persistentElements={[`[id="${popupLayerId}"]`, ...persistentElements]}
        side={direction}
        {...props}
      />
    </DrawerLayoutContext.Provider>
  );
}

/** Groups the parts. The drawer needs no portal, because the browser draws it above the page. */
export function DrawerPortal({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

export function DrawerOverlay({ className, ...props }: ComponentProps<typeof DrawerPrimitive.DrawerBackdrop>) {
  return (
    <DrawerPrimitive.DrawerBackdrop
      className={cn(modalBackdropClass, className)}
      // UI SDK names this part "drawer-backdrop" and ignores a data-slot prop.
      render={<div data-slot="drawer-overlay" />}
      {...props}
    />
  );
}

export function DrawerHeader({ className, ...props }: ComponentProps<"div">) {
  return <OverlayHeader className={className} dataSlot="drawer-header" {...props} />;
}

export function DrawerFooter({ className, ...props }: ComponentProps<"div">) {
  return <OverlayFooter className={className} dataSlot="drawer-footer" {...props} />;
}

export function DrawerTitle({ className, ...props }: ComponentProps<typeof DrawerPrimitive.DrawerTitle>) {
  return <DrawerPrimitive.DrawerTitle className={cn(modalTitleClass, className)} {...props} />;
}

export function DrawerDescription({
  className,
  ...props
}: ComponentProps<typeof DrawerPrimitive.DrawerDescription>) {
  return <DrawerPrimitive.DrawerDescription className={cn(modalDescriptionClass, className)} {...props} />;
}

function snapLength(point: SnapPoint) {
  if (typeof point === "number" && point > 1) return `${point}px`;
  if (typeof point === "string" && !point.endsWith("%")) return point;
  const share = typeof point === "number" ? point : Number.parseFloat(point) / 100;
  return `calc(var(--available-height, 100dvh) * ${share})`;
}

/** Makes the sheet as tall as its largest snap point, because it can never rest higher than its own size. */
function snapHeightStyle(snapPoints: readonly SnapPoint[]): CSSProperties & { "--drawer-height"?: string } {
  if (snapPoints.length === 0 || snapPoints.includes("content")) return {};
  return { "--drawer-height": `max(${snapPoints.map(snapLength).join(", ")})` };
}

/** UI SDK still slides the sheet between heights under reduced motion, so this ends each slide at once. */
function skipSlides(sheet: HTMLElement | null) {
  if (!sheet) return undefined;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const observer = new MutationObserver(() => {
    for (const animation of reducedMotion.matches ? sheet.getAnimations() : []) {
      const frames = animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [];
      const slides = frames.some((frame) => "translate" in frame);
      if (slides && animation.playState === "running") animation.finish();
    }
  });
  observer.observe(sheet, { attributeFilter: ["style"] });
  return () => observer.disconnect();
}

/** A Base UI dialog around the drawer would take the same Escape and close too. */
function keepEscapeInside(event: KeyboardEvent<HTMLDivElement>, onKeyDown?: ComponentProps<"div">["onKeyDown"]) {
  onKeyDown?.(event);
  const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
  if (event.key === "Escape" && inside) event.stopPropagation();
}

const barClass = "mx-auto h-1.5 w-12 shrink-0 rounded-full";
const handleClass = cn("mx-auto flex h-11 w-24 shrink-0 cursor-grab items-center rounded-sm", focusRingClass);

function DrawerGrip({ edge }: { edge: "bottom" | "top" }) {
  const { direction, snapPoints } = useContext(DrawerLayoutContext);
  const { resizeDrawer } = useUiLabels();
  if (direction !== edge) return null;
  const spacing = edge === "top" ? "mt-4" : "mb-4";
  if (snapPoints.length < 2)
    return <div aria-hidden="true" className={cn(barClass, "bg-border-strong", spacing)} />;
  return (
    <DrawerPrimitive.DrawerHandle
      aria-label={resizeDrawer}
      className={cn(handleClass, edge === "top" ? "-mb-5" : "-mt-5")}
    >
      <span aria-hidden="true" className={cn(barClass, "bg-muted-foreground")} />
    </DrawerPrimitive.DrawerHandle>
  );
}

export function DrawerContent({
  className,
  children,
  onKeyDown,
  ...props
}: Omit<ComponentProps<typeof DrawerPrimitive.DrawerContent>, "render">) {
  const { direction, dimsPage, popupLayerId, snapPoints } = useContext(DrawerLayoutContext);
  return (
    <PopupLayer id={popupLayerId}>
      {dimsPage && <DrawerOverlay />}
      <DrawerPrimitive.DrawerContent
        className={cn(sheetClass, contentClassMap[direction], className)}
        data-direction={direction}
        onKeyDown={(event) => keepEscapeInside(event, onKeyDown)}
        {...props}
        // UI SDK merges this element's ref and style with the ones a caller passes.
        render={<div ref={skipSlides} style={snapHeightStyle(snapPoints)} />}
      >
        {(state) => (
          <>
            <DrawerGrip edge="bottom" />
            {typeof children === "function" ? children(state) : children}
            <DrawerGrip edge="top" />
          </>
        )}
      </DrawerPrimitive.DrawerContent>
    </PopupLayer>
  );
}
