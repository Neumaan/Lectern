import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { PanelLeft } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type MouseEvent,
} from "react";
import { buttonVariants } from "./button.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass, modalBackdropClass } from "./utils.ts";

export {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "./sidebar-menu.tsx";

// Source: https://ui.shadcn.com/docs/components/base/sidebar#api-reference
const MOBILE_QUERY = "(max-width: 767px)";
const standaloneSidebarClass =
  "flex w-60 shrink-0 flex-col border-e border-border bg-surface p-4 text-surface-foreground";

type SidebarContextValue = {
  state: "expanded" | "collapsed";
  open: boolean;
  setOpen: (value: boolean) => void;
  openMobile: boolean;
  setOpenMobile: (value: boolean) => void;
  isMobile: boolean;
  toggleSidebar: () => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebar(): SidebarContextValue {
  const context = useContext(SidebarContext);
  if (context === null) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return context;
}

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const handleChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);
  return isMobile;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || target.matches("input, textarea, select");
}

function useSidebarShortcut(toggleSidebar: () => void): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "b") {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);
}

function useSidebarController(
  defaultOpen: boolean,
  openProp: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined,
): SidebarContextValue {
  const isMobile = useIsMobile();
  const [openMobile, setOpenMobile] = useState(false);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = openProp ?? internalOpen;
  const setOpen = useCallback(
    (value: boolean) => (onOpenChange !== undefined ? onOpenChange(value) : setInternalOpen(value)),
    [onOpenChange],
  );
  const toggleSidebar = useCallback(
    () => (isMobile ? setOpenMobile((current) => !current) : setOpen(!open)),
    [isMobile, open, setOpen],
  );
  useSidebarShortcut(toggleSidebar);
  const state: "expanded" | "collapsed" = open ? "expanded" : "collapsed";
  return useMemo(
    () => ({ state, open, setOpen, openMobile, setOpenMobile, isMobile, toggleSidebar }),
    [state, open, setOpen, openMobile, isMobile, toggleSidebar],
  );
}

export function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  className,
  children,
  ...props
}: ComponentProps<"div"> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const value = useSidebarController(defaultOpen, openProp, onOpenChange);
  return (
    <SidebarContext.Provider value={value}>
      <div
        className={cn("group/sidebar-wrapper flex min-h-full w-full bg-background", className)}
        data-slot="sidebar-wrapper"
        data-state={value.state}
        {...props}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

type SidebarProps = ComponentProps<"aside"> & {
  label?: string;
  side?: "start" | "end";
  collapsible?: "offcanvas" | "icon" | "none";
};

function MobileSidebar({
  context,
  label,
  side,
  className,
  children,
}: {
  context: SidebarContextValue;
  label: string | undefined;
  side: "start" | "end";
  className: string | undefined;
  children: ComponentProps<"aside">["children"];
}) {
  const labels = useUiLabels();
  return (
    <DialogPrimitive.Root onOpenChange={context.setOpenMobile} open={context.openMobile}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={modalBackdropClass} data-slot="sidebar-overlay" />
        <DialogPrimitive.Popup
          className={cn(
            "fixed inset-y-0 z-(--z-modal) flex w-72 max-w-full flex-col border-border bg-surface text-surface-foreground shadow-lg",
            side === "start" ? "start-0 border-e" : "end-0 border-s",
            className,
          )}
          data-mobile="true"
          data-side={side}
          data-slot="sidebar"
        >
          <DialogPrimitive.Title className="sr-only">{label ?? labels.sidebar}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function resolveDesktopWidthClass(state: "expanded" | "collapsed", collapsible: "offcanvas" | "icon" | "none") {
  if (state === "expanded") {
    return "w-60";
  }
  return collapsible === "icon" ? "w-14" : "w-0 overflow-hidden border-none p-0";
}

function DesktopSidebar({
  context,
  side,
  collapsible,
  className,
  ...props
}: SidebarProps & { context: SidebarContextValue; side: "start" | "end"; collapsible: "offcanvas" | "icon" }) {
  return (
    <aside
      aria-label={props.label}
      className={cn(
        "flex shrink-0 flex-col border-border bg-surface text-surface-foreground transition-[width] duration-(--motion-base)",
        side === "start" ? "border-e" : "border-s",
        resolveDesktopWidthClass(context.state, collapsible),
        className,
      )}
      data-collapsible={context.state === "collapsed" ? collapsible : ""}
      data-side={side}
      data-slot="sidebar"
      data-state={context.state}
      {...props}
    />
  );
}

export function Sidebar({ side = "start", collapsible = "offcanvas", ...props }: SidebarProps) {
  const context = useContext(SidebarContext);
  if (context === null || collapsible === "none") {
    return (
      <aside
        aria-label={props.label}
        className={cn(standaloneSidebarClass, props.className)}
        data-slot="sidebar"
        {...props}
      />
    );
  }
  if (context.isMobile) {
    return (
      <MobileSidebar className={props.className} context={context} label={props.label} side={side}>
        {props.children}
      </MobileSidebar>
    );
  }
  return <DesktopSidebar collapsible={collapsible} context={context} side={side} {...props} />;
}

export function SidebarTrigger({ className, onClick, ...props }: ComponentProps<"button">) {
  const { toggleSidebar } = useSidebar();
  const labels = useUiLabels();
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    toggleSidebar();
  };
  return (
    <button
      className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), className)}
      data-slot="sidebar-trigger"
      onClick={handleClick}
      type="button"
      {...props}
    >
      <PanelLeft aria-hidden="true" className="size-4" />
      <span className="sr-only">{labels.toggleSidebar}</span>
    </button>
  );
}

export function SidebarRail({ className, ...props }: ComponentProps<"button">) {
  const { toggleSidebar } = useSidebar();
  const labels = useUiLabels();
  return (
    <button
      aria-label={labels.toggleSidebar}
      className={cn(
        "w-1.5 shrink-0 cursor-ew-resize bg-transparent transition-colors hover:bg-border-strong",
        focusRingClass,
        className,
      )}
      data-slot="sidebar-rail"
      onClick={toggleSidebar}
      tabIndex={-1}
      title={labels.toggleSidebar}
      type="button"
      {...props}
    />
  );
}

export function SidebarInset({ className, ...props }: ComponentProps<"main">) {
  return (
    <main
      className={cn("relative flex min-w-0 flex-1 flex-col bg-background", className)}
      data-slot="sidebar-inset"
      {...props}
    />
  );
}
