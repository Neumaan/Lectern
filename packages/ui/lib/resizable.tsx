import {
  createResizableController,
  ResizableHandle as ResizableHandlePrimitive,
  Resizable as ResizablePrimitive,
  ResizablePanel as ResizablePanelPrimitive,
} from "@ui-sdk/react/resizable";
import { GripVertical } from "lucide-react";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass } from "./utils.ts";

export { createResizableController };

const groupClass = "isolate flex h-full w-full";

// Source: https://ui-sdk.dev/docs/react/components/resizable#api-reference
export function ResizablePanelGroup({ className, ...props }: ComponentProps<typeof ResizablePrimitive>) {
  return (
    <ResizablePrimitive
      className={cn(groupClass, className)}
      // UI SDK ignores a `data-slot` prop. Only the rendered element can rename the part.
      render={<div data-slot="resizable-panel-group" />}
      {...props}
    />
  );
}

/** Sizes are percentages as numbers, or strings with `%`, `px` or `rem`. */
export function ResizablePanel({ className, ...props }: ComponentProps<typeof ResizablePanelPrimitive>) {
  return <ResizablePanelPrimitive className={cn("overflow-auto", className)} {...props} />;
}

export function ResizableHandle({
  withHandle = false,
  className,
  "aria-label": ariaLabel,
  ...props
}: ComponentProps<typeof ResizableHandlePrimitive> & { withHandle?: boolean }) {
  const labels = useUiLabels();
  return (
    <ResizableHandlePrimitive
      aria-label={ariaLabel ?? labels.resizePanels}
      className={cn(
        "group/resizable-handle relative z-10 flex items-center justify-center bg-border",
        "transition-[background-color,box-shadow] duration-(--motion-fast)",
        "data-[orientation=horizontal]:w-px data-[orientation=vertical]:h-px",
        "not-data-[dragging]:data-[hovering]:bg-border-strong not-data-[dragging]:data-[hovering]:ring-border-strong",
        "data-[hovering]:ring-1 data-[dragging]:bg-ring data-[dragging]:ring-1 data-[dragging]:ring-ring",
        focusRingClass,
        className,
      )}
      {...props}
    >
      {withHandle && (
        <span
          aria-hidden="true"
          className="flex h-6 w-3 shrink-0 items-center justify-center rounded-sm border border-border bg-surface-elevated text-muted-foreground group-data-[orientation=vertical]/resizable-handle:rotate-90"
        >
          <GripVertical className="size-3" />
        </span>
      )}
    </ResizableHandlePrimitive>
  );
}

export function Resizable({
  start,
  end,
  defaultSplit = 50,
  autoSaveId,
}: {
  start: ReactNode;
  end: ReactNode;
  defaultSplit?: number;
  autoSaveId?: string;
}) {
  const [controller] = useState(createResizableController);
  const generatedId = useId();
  // A saved layout is stored under its panel ids, so they must stay the same between visits.
  const id = autoSaveId ?? generatedId;
  return (
    <ResizablePrimitive
      className={cn(groupClass, "rounded-md border border-border")}
      controller={controller}
      {...(autoSaveId !== undefined && { autoSaveId })}
    >
      <ResizablePanel className="p-3" defaultSize={defaultSplit} id={`${id}-start`} minSize={20}>
        {start}
      </ResizablePanel>
      <ResizableHandle
        onDoubleClick={(event) => {
          // UI SDK resets to the layout it loaded, which can be the saved one a person wants to undo.
          event.preventDefault();
          controller.setLayout([defaultSplit, 100 - defaultSplit], {
            event: event.nativeEvent,
            reason: "handle-reset",
          });
        }}
      />
      <ResizablePanel className="p-3" id={`${id}-end`} minSize={20}>
        {end}
      </ResizablePanel>
    </ResizablePrimitive>
  );
}
