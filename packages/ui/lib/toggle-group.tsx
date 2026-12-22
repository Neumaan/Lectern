import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { cva, type VariantProps } from "class-variance-authority";
import { createContext, useContext, useMemo, type ComponentProps } from "react";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/toggle#api-reference
// Source: https://ui.shadcn.com/docs/components/base/toggle-group#api-reference
export const toggleVariants = cva(
  cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors select-none",
    "hover:bg-accent hover:text-accent-foreground",
    "disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground",
    "data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground",
    "data-[pressed]:bg-primary data-[pressed]:text-primary-foreground",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    focusRingClass,
  ),
  {
    variants: {
      variant: {
        default: "border border-border bg-background text-foreground",
        outline: "border border-input bg-transparent text-foreground",
      },
      size: {
        sm: "h-8 min-w-8 px-2.5 text-xs",
        default: "h-9 min-w-9 px-3 text-sm",
        lg: "h-10 min-w-10 px-4 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

type ToggleVariantProps = VariantProps<typeof toggleVariants>;

const ToggleGroupContext = createContext<ToggleVariantProps>({
  variant: "default",
  size: "default",
});

export function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: ComponentProps<typeof TogglePrimitive> & ToggleVariantProps) {
  return (
    <TogglePrimitive className={cn(toggleVariants({ variant, size }), className)} data-slot="toggle" {...props} />
  );
}

export function ToggleGroup<Value extends string = string>({
  className,
  variant = "default",
  size = "default",
  orientation = "horizontal",
  children,
  ...props
}: ToggleGroupPrimitive.Props<Value> & ToggleVariantProps) {
  const contextValue = useMemo(() => ({ variant, size }), [variant, size]);
  return (
    <ToggleGroupPrimitive
      className={cn(
        "inline-flex items-center gap-1 rounded-md bg-muted p-1 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch data-[disabled]:opacity-50",
        className,
      )}
      data-orientation={orientation}
      data-size={size}
      data-slot="toggle-group"
      data-variant={variant}
      orientation={orientation}
      {...props}
    >
      <ToggleGroupContext.Provider value={contextValue}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  );
}

export function ToggleGroupItem({
  className,
  variant,
  size,
  ...props
}: ComponentProps<typeof TogglePrimitive> & ToggleVariantProps) {
  const context = useContext(ToggleGroupContext);
  const resolvedVariant = variant ?? context.variant;
  const resolvedSize = size ?? context.size;
  return (
    <TogglePrimitive
      className={cn(toggleVariants({ variant: resolvedVariant, size: resolvedSize }), className)}
      data-size={resolvedSize}
      data-slot="toggle-group-item"
      data-variant={resolvedVariant}
      {...props}
    />
  );
}
