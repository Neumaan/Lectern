import { createContext, useContext, type ReactNode } from "react";
import { cn } from "./utils.ts";

const PhoneSheetContext = createContext(false);

/** True for a row whose popup is showing as a phone sheet instead of a popover. */
export function useInPhoneSheet(): boolean {
  return useContext(PhoneSheetContext);
}

/** The surface. UI SDK owns `translate`. The solid shadows fill the gap an upward drag opens below the sheet. */
export const phoneSheetClass = cn(
  "mx-auto flex max-h-[calc(var(--available-height)-3rem)] w-full max-w-lg flex-col rounded-t-lg border-t border-border min-[32rem]:border-x",
  "bg-popover text-popover-foreground outline-none [--sheet-backdrop:var(--overlay-scrim)]",
  "shadow-[0_4rem_0_var(--popover),0_8rem_0_var(--popover)]",
  "before:mx-auto before:my-2 before:h-1 before:w-10 before:shrink-0 before:rounded-full before:bg-border-strong",
);

/** A row. On touch, only a pressed row is tinted, so the row focused on opening does not look chosen. */
export const phoneSheetRowClass = cn(
  "min-h-11 gap-3 rounded-md px-3 py-2.5 text-base [&>svg]:size-5 [&>svg]:shrink-0 active:bg-accent data-[disabled]:bg-transparent",
  "pointer-coarse:in-data-[modality=pointer]:data-[highlighted]:not-active:bg-popover!",
);

/** The row at the top of a nested level. It stays in view and carries the way back beside the level's title. */
export const phoneSheetBackRowClass =
  "sticky top-0 z-10 -mx-2 mb-1 justify-center rounded-none border-b border-border bg-popover px-20 font-medium [&_svg]:size-5";

/** The scrolling part of the sheet, so the handle above it stays in view. */
export function PhoneSheetBody({ children }: { children: ReactNode }) {
  return (
    <PhoneSheetContext.Provider value={true}>
      <div className="scroll-pb-9 overflow-y-auto px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </PhoneSheetContext.Provider>
  );
}
