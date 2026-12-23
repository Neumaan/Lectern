import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { createContext, useContext, type ComponentProps } from "react";
import { OverlayFooter, OverlayHeader, modalDescriptionClass, modalTitleClass } from "./overlay-shared.tsx";
import { cn, modalBackdropClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/drawer#api-reference
// Source: https://base-ui.com/react/components/drawer#api-reference
export type DrawerDirection = "bottom" | "top" | "left" | "right";

const swipeDirectionMap = {
  bottom: "down",
  top: "up",
  left: "left",
  right: "right",
} as const;

const viewportClassMap: Record<DrawerDirection, string> = {
  bottom: "fixed inset-0 z-(--z-modal) flex items-end justify-center",
  top: "fixed inset-0 z-(--z-modal) flex items-start justify-center",
  left: "fixed inset-0 z-(--z-modal) flex items-stretch justify-start",
  right: "fixed inset-0 z-(--z-modal) flex items-stretch justify-end",
};

const popupClassMap: Record<DrawerDirection, string> = {
  bottom: "w-full max-w-2xl rounded-t-lg border border-border bg-popover p-6 text-popover-foreground shadow-lg",
  top: "w-full max-w-2xl rounded-b-lg border border-border bg-popover p-6 text-popover-foreground shadow-lg",
  left: "h-full w-80 max-w-full rounded-r-lg border-r border-border bg-popover p-6 text-popover-foreground shadow-lg",
  right:
    "h-full w-80 max-w-full rounded-l-lg border-l border-border bg-popover p-6 text-popover-foreground shadow-lg",
};

const DrawerDirectionContext = createContext<DrawerDirection>("bottom");

export function Drawer({
  direction = "bottom",
  swipeDirection,
  ...props
}: ComponentProps<typeof DrawerPrimitive.Root> & { direction?: DrawerDirection }) {
  return (
    <DrawerDirectionContext.Provider value={direction}>
      <DrawerPrimitive.Root swipeDirection={swipeDirection ?? swipeDirectionMap[direction]} {...props} />
    </DrawerDirectionContext.Provider>
  );
}

export const DrawerTrigger = DrawerPrimitive.Trigger;
export const DrawerPortal = DrawerPrimitive.Portal;

export function DrawerClose({ className, ...props }: ComponentProps<typeof DrawerPrimitive.Close>) {
  return <DrawerPrimitive.Close className={cn(className)} data-slot="drawer-close" {...props} />;
}

export function DrawerOverlay({ className, ...props }: ComponentProps<typeof DrawerPrimitive.Backdrop>) {
  return (
    <DrawerPrimitive.Backdrop
      className={cn(modalBackdropClass, className)}
      data-slot="drawer-overlay"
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

export function DrawerTitle({ className, ...props }: ComponentProps<typeof DrawerPrimitive.Title>) {
  return <DrawerPrimitive.Title className={cn(modalTitleClass, className)} data-slot="drawer-title" {...props} />;
}

export function DrawerDescription({ className, ...props }: ComponentProps<typeof DrawerPrimitive.Description>) {
  return (
    <DrawerPrimitive.Description
      className={cn(modalDescriptionClass, className)}
      data-slot="drawer-description"
      {...props}
    />
  );
}

export function DrawerContent({
  className,
  children,
  direction,
  ...props
}: ComponentProps<typeof DrawerPrimitive.Popup> & { direction?: DrawerDirection }) {
  const contextDirection = useContext(DrawerDirectionContext);
  const resolved = direction ?? contextDirection;
  const showHandle = resolved === "bottom" || resolved === "top";
  return (
    <DrawerPortal>
      <DrawerOverlay />
      <DrawerPrimitive.Viewport className={viewportClassMap[resolved]}>
        <DrawerPrimitive.Popup
          className={cn(popupClassMap[resolved], className)}
          data-direction={resolved}
          data-slot="drawer-content"
          {...props}
        >
          {showHandle && (
            <div aria-hidden="true" className="mx-auto mb-4 h-1.5 w-12 shrink-0 rounded-full bg-muted" />
          )}
          {children}
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPortal>
  );
}
