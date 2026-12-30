import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const focusRingClass =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid";

/** Grows a control to the 44px touch size in `docs/design.md`. A mouse keeps the compact size. */
export const touchTargetClass = "pointer-coarse:min-h-11 pointer-coarse:min-w-11";

export const controlBorderClass = "border border-input bg-input-bg text-foreground";

export const overlaySurfaceClass = "rounded-lg border border-border bg-popover text-popover-foreground shadow-md";

export const modalBackdropClass = "fixed inset-0 z-(--z-modal) bg-overlay-scrim";

export const modalViewportClass = "fixed inset-0 z-(--z-modal) flex items-center justify-center p-4";

export const menuItemClass =
  "flex cursor-default select-none items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground pointer-coarse:min-h-11";
