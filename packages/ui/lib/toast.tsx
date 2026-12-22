import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { buttonVariants } from "./button.tsx";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/toast#api-reference
// Source: https://base-ui.com/react/components/toast#api-reference
export const ToastProvider = ToastPrimitive.Provider;
export const useToastManager = ToastPrimitive.useToastManager;
export const createToastManager = ToastPrimitive.createToastManager;

const toastVariants = cva("rounded-md border p-3 shadow-md transition-all", {
  variants: {
    variant: {
      default: "border-border bg-popover text-popover-foreground",
      info: "border-info-soft-border bg-info-soft-bg text-info-soft-fg",
      success: "border-success-soft-border bg-success-soft-bg text-success-soft-fg",
      warning: "border-warning-soft-border bg-warning-soft-bg text-warning-soft-fg",
      destructive: "border-destructive-soft-border bg-destructive-soft-bg text-destructive-soft-fg",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

const toastTypeVariantMap: Record<string, NonNullable<VariantProps<typeof toastVariants>["variant"]>> = {
  info: "info",
  success: "success",
  warning: "warning",
  error: "destructive",
  destructive: "destructive",
};

export function ToastViewport({ className, ...props }: ComponentProps<typeof ToastPrimitive.Viewport>) {
  return (
    <ToastPrimitive.Viewport
      className={cn(
        "fixed end-4 bottom-4 z-(--z-modal) flex w-full max-w-sm flex-col gap-2 outline-none",
        className,
      )}
      data-slot="toast-viewport"
      {...props}
    />
  );
}

export function ToastRoot({
  className,
  variant,
  toast,
  ...props
}: ComponentProps<typeof ToastPrimitive.Root> & VariantProps<typeof toastVariants>) {
  const mappedVariant = toast.type === undefined ? "default" : (toastTypeVariantMap[toast.type] ?? "default");
  const resolvedVariant = variant ?? mappedVariant;
  return (
    <ToastPrimitive.Root
      className={cn(toastVariants({ variant: resolvedVariant }), className)}
      data-slot="toast-root"
      data-variant={resolvedVariant}
      toast={toast}
      {...props}
    />
  );
}

export function ToastContent({ className, ...props }: ComponentProps<typeof ToastPrimitive.Content>) {
  return (
    <ToastPrimitive.Content
      className={cn("flex flex-col gap-1", className)}
      data-slot="toast-content"
      {...props}
    />
  );
}

export function ToastTitle({ className, ...props }: ComponentProps<typeof ToastPrimitive.Title>) {
  return (
    <ToastPrimitive.Title className={cn("text-sm font-medium", className)} data-slot="toast-title" {...props} />
  );
}

export function ToastDescription({ className, ...props }: ComponentProps<typeof ToastPrimitive.Description>) {
  return (
    <ToastPrimitive.Description
      className={cn("text-xs text-muted-foreground", className)}
      data-slot="toast-description"
      {...props}
    />
  );
}

export function ToastAction({ className, ...props }: ComponentProps<typeof ToastPrimitive.Action>) {
  return (
    <ToastPrimitive.Action
      className={cn(buttonVariants({ variant: "outline", size: "xs" }), className)}
      data-slot="toast-action"
      {...props}
    />
  );
}

export function ToastClose({ className, ...props }: ComponentProps<typeof ToastPrimitive.Close>) {
  return (
    <ToastPrimitive.Close
      className={cn(
        "mt-2 rounded-sm text-xs underline underline-offset-4 hover:opacity-80",
        focusRingClass,
        className,
      )}
      data-slot="toast-close"
      {...props}
    />
  );
}
