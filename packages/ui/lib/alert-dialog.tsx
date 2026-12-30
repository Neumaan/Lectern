import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { buttonVariants } from "./button.tsx";
import { OverlayFooter, OverlayHeader, modalDescriptionClass, modalTitleClass } from "./overlay-shared.tsx";
import { layeredPortal } from "./popup-layer.tsx";
import { cn, modalBackdropClass, modalViewportClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/alert-dialog#api-reference
// Source: https://base-ui.com/react/components/alert-dialog#api-reference
export const AlertDialog = AlertDialogPrimitive.Root;
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger;
export const AlertDialogPortal = layeredPortal(AlertDialogPrimitive.Portal);

export function AlertDialogClose({ className, ...props }: ComponentProps<typeof AlertDialogPrimitive.Close>) {
  return <AlertDialogPrimitive.Close className={cn(className)} data-slot="alert-dialog-close" {...props} />;
}

export function AlertDialogOverlay({ className, ...props }: ComponentProps<typeof AlertDialogPrimitive.Backdrop>) {
  return (
    <AlertDialogPrimitive.Backdrop
      className={cn(modalBackdropClass, className)}
      data-slot="alert-dialog-overlay"
      {...props}
    />
  );
}

export function AlertDialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <OverlayHeader className={className} dataSlot="alert-dialog-header" {...props} />;
}

export function AlertDialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <OverlayFooter className={className} dataSlot="alert-dialog-footer" {...props} />;
}

export function AlertDialogTitle({ className, ...props }: ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      className={cn(modalTitleClass, className)}
      data-slot="alert-dialog-title"
      {...props}
    />
  );
}

export function AlertDialogDescription({
  className,
  ...props
}: ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      className={cn(modalDescriptionClass, className)}
      data-slot="alert-dialog-description"
      {...props}
    />
  );
}

export function AlertDialogMedia({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mb-2 inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      data-slot="alert-dialog-media"
      {...props}
    />
  );
}

export function AlertDialogAction({
  className,
  variant = "default",
  size = "default",
  ...props
}: ComponentProps<typeof AlertDialogPrimitive.Close> & VariantProps<typeof buttonVariants>) {
  return (
    <AlertDialogPrimitive.Close
      className={cn(buttonVariants({ variant, size }), className)}
      data-slot="alert-dialog-action"
      {...props}
    />
  );
}

export function AlertDialogCancel({
  className,
  variant = "outline",
  size = "default",
  ...props
}: ComponentProps<typeof AlertDialogPrimitive.Close> & VariantProps<typeof buttonVariants>) {
  return (
    <AlertDialogPrimitive.Close
      className={cn(buttonVariants({ variant, size }), className)}
      data-slot="alert-dialog-cancel"
      {...props}
    />
  );
}

const alertDialogSizeVariants = cva("", {
  variants: {
    size: {
      default: "w-full max-w-md p-6",
      sm: "w-full max-w-xs p-5",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

export function AlertDialogContent({
  className,
  children,
  size = "default",
  ...props
}: ComponentProps<typeof AlertDialogPrimitive.Popup> & VariantProps<typeof alertDialogSizeVariants>) {
  const resolvedSize = size ?? "default";
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Viewport className={modalViewportClass}>
        <AlertDialogPrimitive.Popup
          className={cn(alertDialogSizeVariants({ size: resolvedSize }), overlaySurfaceClass, className)}
          data-size={resolvedSize}
          data-slot="alert-dialog-content"
          {...props}
        >
          {children}
        </AlertDialogPrimitive.Popup>
      </AlertDialogPrimitive.Viewport>
    </AlertDialogPortal>
  );
}
