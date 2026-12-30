import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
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
import { cn, modalBackdropClass, modalViewportClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/dialog#api-reference
// Source: https://base-ui.com/react/components/dialog#api-reference
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = layeredPortal(DialogPrimitive.Portal);

export function DialogClose({ className, ...props }: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close className={cn(className)} data-slot="dialog-close" {...props} />;
}

export function DialogOverlay({ className, ...props }: ComponentProps<typeof DialogPrimitive.Backdrop>) {
  return (
    <DialogPrimitive.Backdrop
      className={cn(modalBackdropClass, className)}
      data-slot="dialog-overlay"
      {...props}
    />
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <OverlayHeader className={className} dataSlot="dialog-header" {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <OverlayFooter className={className} dataSlot="dialog-footer" {...props} />;
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn(modalTitleClass, className)} data-slot="dialog-title" {...props} />;
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn(modalDescriptionClass, className)}
      data-slot="dialog-description"
      {...props}
    />
  );
}

export function DialogContent({
  className,
  children,
  showCloseButton = false,
  ...props
}: ComponentProps<typeof DialogPrimitive.Popup> & { showCloseButton?: boolean }) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Viewport className={modalViewportClass}>
        <DialogPrimitive.Popup
          className={cn(showCloseButton && "relative", "w-full max-w-md p-6", overlaySurfaceClass, className)}
          data-slot="dialog-content"
          {...props}
        >
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close className={modalCloseButtonClass} data-slot="dialog-close-button">
              <CloseIcon />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Viewport>
    </DialogPortal>
  );
}
