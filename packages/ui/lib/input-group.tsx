import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { Button, type ButtonProps } from "./button.tsx";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/input-group#api-reference
export function InputGroup({ className, ...props }: ComponentProps<"fieldset">) {
  return (
    <fieldset
      className={cn(
        "group/input-group relative m-0 flex h-9 w-full min-w-0 items-center rounded-md border border-input bg-input-bg p-0 transition-colors",
        "has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:items-stretch",
        "has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:items-stretch",
        "has-[>textarea]:h-auto has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]]:outline-destructive",
        "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
        className,
      )}
      data-slot="input-group"
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex items-center gap-2 text-sm font-medium text-muted-foreground select-none [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start": "order-first ps-3",
        "inline-end": "order-last pe-3",
        "block-start": "order-first w-full justify-start border-b border-border px-3 py-2",
        "block-end": "order-last w-full justify-start border-t border-border px-3 py-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

export function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      className={cn(inputGroupAddonVariants({ align }), className)}
      data-align={align}
      data-slot="input-group-addon"
      {...props}
    />
  );
}

const inputGroupButtonVariants = cva(
  "flex items-center gap-2 text-sm shadow-none pointer-coarse:min-h-0 pointer-coarse:min-w-0",
  {
    variants: {
      size: {
        xs: "h-6 gap-1 rounded-sm px-2 text-xs",
        sm: "h-8 gap-1.5 rounded-sm px-2.5 text-sm",
        "icon-xs": "size-6 rounded-sm p-0",
        "icon-sm": "size-8 rounded-sm p-0",
      },
    },
    defaultVariants: {
      size: "xs",
    },
  },
);

export function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<ButtonProps, "size"> & VariantProps<typeof inputGroupButtonVariants>) {
  return (
    <Button
      className={cn(inputGroupButtonVariants({ size }), className)}
      data-size={size}
      data-slot="input-group-button"
      size={size}
      type={type}
      variant={variant}
      {...props}
    />
  );
}

export function InputGroupText({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="input-group-text"
      {...props}
    />
  );
}

export function InputGroupInput({ className, ...props }: ComponentProps<typeof InputPrimitive>) {
  return (
    <InputPrimitive
      className={cn(
        "h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground",
        className,
      )}
      data-slot="input-group-input"
      {...props}
    />
  );
}

export function InputGroupTextarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full flex-1 resize-none rounded-none border-0 bg-transparent px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-foreground",
        className,
      )}
      data-slot="input-group-textarea"
      {...props}
    />
  );
}
