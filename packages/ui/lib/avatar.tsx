import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./utils.ts";

export type AvatarSize = "sm" | "default" | "lg";

const avatarSizeClasses: Record<AvatarSize, { size: string; text: string }> = {
  sm: { size: "size-7", text: "text-xs" },
  default: { size: "size-9", text: "text-sm" },
  lg: { size: "size-12", text: "text-base" },
};

const avatarBadgeSizeClasses: Record<AvatarSize, string> = {
  sm: "size-2",
  default: "size-2.5",
  lg: "size-3",
};

export type AvatarProps = {
  src?: string;
  alt?: string;
  fallback?: string;
  size?: AvatarSize;
  className?: string;
  children?: ReactNode;
};

// Source: https://ui.shadcn.com/docs/components/base/avatar#api-reference
export function Avatar({ src, alt = "", fallback, size = "default", className, children }: AvatarProps) {
  const dimensions = avatarSizeClasses[size];
  if (children !== undefined) {
    return (
      <AvatarPrimitive.Root
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center rounded-full bg-muted font-medium text-foreground",
          dimensions.size,
          dimensions.text,
          className,
        )}
        data-size={size}
        data-slot="avatar"
      >
        {children}
      </AvatarPrimitive.Root>
    );
  }
  return (
    <AvatarPrimitive.Root
      className={cn(
        "inline-flex",
        dimensions.size,
        "items-center justify-center overflow-hidden rounded-full bg-muted",
        dimensions.text,
        "font-medium text-foreground",
        className,
      )}
      data-size={size}
      data-slot="avatar"
    >
      {src !== undefined && <AvatarImage alt={alt} src={src} />}
      <AvatarFallback>{fallback}</AvatarFallback>
    </AvatarPrimitive.Root>
  );
}

export function AvatarImage({ className, ...props }: ComponentProps<typeof AvatarPrimitive.Image>) {
  return (
    <AvatarPrimitive.Image
      className={cn("size-full rounded-full object-cover", className)}
      data-slot="avatar-image"
      {...props}
    />
  );
}

export function AvatarFallback({ className, ...props }: ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      className={cn("flex size-full items-center justify-center rounded-full bg-muted text-foreground", className)}
      data-slot="avatar-fallback"
      {...props}
    />
  );
}

export function AvatarBadge({
  className,
  size = "default",
  ...props
}: ComponentProps<"span"> & { size?: AvatarSize }) {
  return (
    <span
      className={cn(
        "absolute end-0 bottom-0 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-background",
        avatarBadgeSizeClasses[size],
        className,
      )}
      data-slot="avatar-badge"
      {...props}
    />
  );
}

export function AvatarGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background", className)}
      data-slot="avatar-group"
      {...props}
    />
  );
}

export function AvatarGroupCount({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium text-muted-foreground ring-2 ring-background",
        className,
      )}
      data-slot="avatar-group-count"
      {...props}
    />
  );
}
