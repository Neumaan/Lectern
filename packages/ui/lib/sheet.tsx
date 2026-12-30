import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import {
  CloseIcon,
  OverlayFooter,
  OverlayHeader,
  modalCloseButtonClass,
  modalDescriptionClass,
  modalTitleClass,
} from "./overlay-shared.tsx";
import { layeredPortal } from "./popup-layer.tsx";
import { cn, modalBackdropClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/sheet#api-reference
// Source: https://base-ui.com/react/components/dialog#api-reference
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetPortal = layeredPortal(DialogPrimitive.Portal);

export function SheetClose({ className, ...props }: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close className={cn(className)} data-slot="sheet-close" {...props} />;
}

export function SheetOverlay({ className, ...props }: ComponentProps<typeof DialogPrimitive.Backdrop>) {
  return (
    <DialogPrimitive.Backdrop className={cn(modalBackdropClass, className)} data-slot="sheet-overlay" {...props} />
  );
}

export function SheetHeader({ className, ...props }: ComponentProps<"div">) {
  return <OverlayHeader className={className} dataSlot="sheet-header" {...props} />;
}

export function SheetFooter({ className, ...props }: ComponentProps<"div">) {
  return <OverlayFooter className={className} dataSlot="sheet-footer" {...props} />;
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn(modalTitleClass, className)} data-slot="sheet-title" {...props} />;
}

export function SheetDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn(modalDescriptionClass, className)}
      data-slot="sheet-description"
      {...props}
    />
  );
}

const sheetVariants = cva(
  "fixed z-(--z-modal) max-w-full border-border bg-popover p-6 text-popover-foreground shadow-lg",
  {
    variants: {
      side: {
        start: "inset-y-0 w-80 start-0 border-e",
        end: "inset-y-0 w-80 end-0 border-s",
        left: "inset-y-0 w-80 left-0 border-r",
        right: "inset-y-0 w-80 right-0 border-l",
        top: "inset-x-0 top-0 h-auto border-b",
        bottom: "inset-x-0 bottom-0 h-auto border-t",
      },
    },
    defaultVariants: {
      side: "end",
    },
  },
);

export function SheetContent({
  side = "end",
  className,
  children,
  showCloseButton = false,
  ...props
}: ComponentProps<typeof DialogPrimitive.Popup> &
  VariantProps<typeof sheetVariants> & { showCloseButton?: boolean }) {
  return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Popup
        className={cn(sheetVariants({ side }), className)}
        data-side={side ?? "end"}
        data-slot="sheet-content"
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close className={modalCloseButtonClass} data-slot="sheet-close-button">
            <CloseIcon />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </SheetPortal>
  );
}
