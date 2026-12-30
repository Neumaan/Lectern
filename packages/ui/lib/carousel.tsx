import { formatCopy, formatNumber } from "@acme/config";
import {
  Carousel as CarouselPrimitive,
  CarouselContent as CarouselContentPrimitive,
  CarouselItem as CarouselItemPrimitive,
  CarouselNext as CarouselNextPrimitive,
  CarouselPrevious as CarouselPreviousPrimitive,
  CarouselViewport as CarouselViewportPrimitive,
  createCarouselController,
  type CarouselController,
  type CarouselOptions,
} from "@ui-sdk/react/carousel";
import type { VariantProps } from "class-variance-authority";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { buttonVariants } from "./button.tsx";
import { useUiLabels, useUiLocalization } from "./ui-kit.tsx";
import { cn, focusRingClass } from "./utils.ts";

export { createCarouselController };

type CarouselState = {
  /** The current page, from 0. `total` counts pages, so it equals the slide count at one slide per page. */
  index: number;
  total: number;
  orientation: "horizontal" | "vertical";
  canScrollPrev: boolean;
  canScrollNext: boolean;
  scrollPrev: () => void;
  scrollNext: () => void;
};

type CarouselContextValue = CarouselState & { slideCount: number; registerSlide: () => () => void };

const CarouselContext = createContext<CarouselContextValue | null>(null);

function useCarouselContext(): CarouselContextValue {
  const context = useContext(CarouselContext);
  if (context === null) {
    throw new Error("useCarousel must be used within a <Carousel />");
  }
  return context;
}

export const useCarousel: () => CarouselState = useCarouselContext;

/** `page`, `defaultPage` and `onPageChange` count from 1. */
export type CarouselProps = Pick<
  CarouselOptions,
  | "align"
  | "controller"
  | "defaultPage"
  | "dragFree"
  | "loop"
  | "onPageChange"
  | "orientation"
  | "page"
  | "slidesPerPage"
> & {
  items?: readonly ReactNode[];
  label: string;
  className?: string;
  children?: ReactNode;
};

function CarouselLegacyItems({ items }: { items: readonly ReactNode[] }) {
  const { index, total } = useCarousel();
  return (
    <>
      <CarouselContent>
        {items.map((item, itemIndex) => (
          <CarouselItem key={itemIndex}>{item}</CarouselItem>
        ))}
      </CarouselContent>
      <div className="flex items-center justify-between">
        <CarouselPrevious />
        <span className="text-xs tabular-nums text-muted-foreground">
          {index + 1} / {total}
        </span>
        <CarouselNext />
      </div>
    </>
  );
}

// Source: https://ui-sdk.dev/docs/react/components/carousel#api-reference
export function Carousel({ items, label, className, controller, children, ...props }: CarouselProps) {
  const labels = useUiLabels();
  const [ownController] = useState(createCarouselController);
  const { next, previous } = controller ?? ownController;
  const [slideCount, setSlideCount] = useState(0);
  const registerSlide = useCallback(() => {
    setSlideCount((count) => count + 1);
    return () => setSlideCount((count) => count - 1);
  }, []);

  return (
    <CarouselPrimitive
      aria-label={label}
      aria-roledescription={labels.carousel}
      className={cn("grid gap-3", className)}
      controller={controller ?? ownController}
      {...props}
    >
      {({ page, pageCount, orientation, canPrevious, canNext }) => (
        <CarouselContext.Provider
          value={{
            index: page - 1,
            total: pageCount ?? items?.length ?? 0,
            orientation,
            canScrollPrev: canPrevious,
            canScrollNext: canNext,
            scrollPrev: () => previous(),
            scrollNext: () => next(),
            slideCount,
            registerSlide,
          }}
        >
          {items === undefined ? children : <CarouselLegacyItems items={items} />}
        </CarouselContext.Provider>
      )}
    </CarouselPrimitive>
  );
}

/** A vertical carousel is as tall as its current page. Set a height in `viewportClassName` to show more. */
export function CarouselContent({
  className,
  viewportClassName,
  ...props
}: ComponentProps<typeof CarouselContentPrimitive> & { viewportClassName?: string }) {
  return (
    <CarouselViewportPrimitive
      className={cn(
        "rounded-md border border-border bg-surface-elevated [scrollbar-width:none]",
        "data-[orientation=vertical]:h-(--carousel-page-height)",
        focusRingClass,
        viewportClassName,
      )}
    >
      <CarouselContentPrimitive className={cn("flex", className)} {...props} />
    </CarouselViewportPrimitive>
  );
}

export function CarouselItem({
  className,
  ...props
}: Omit<ComponentProps<typeof CarouselItemPrimitive>, "render">) {
  const { slideCount, registerSlide } = useCarouselContext();
  const labels = useUiLabels();
  const localization = useUiLocalization();
  useEffect(registerSlide, [registerSlide]);
  const position = (index: number) =>
    formatCopy(labels.slidePosition, {
      position: formatNumber(index + 1, localization),
      total: formatNumber(slideCount, localization),
    });
  return (
    <CarouselItemPrimitive
      aria-roledescription={labels.slide}
      className={cn("min-w-0 shrink-0 basis-full p-4", className)}
      // UI SDK names an unlabelled slide in English, so the name is there from the first render.
      render={(itemProps, { index }) => (
        <div aria-label={index < 0 ? labels.slide : position(index)} {...itemProps} />
      )}
      {...props}
    />
  );
}

type CarouselStepProps = ComponentProps<typeof CarouselNextPrimitive> & VariantProps<typeof buttonVariants>;

export function CarouselPrevious({ variant = "outline", size = "sm", className, ...props }: CarouselStepProps) {
  const labels = useUiLabels();
  return (
    <CarouselPreviousPrimitive className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {props.children ?? labels.previous}
    </CarouselPreviousPrimitive>
  );
}

export function CarouselNext({ variant = "outline", size = "sm", className, ...props }: CarouselStepProps) {
  const labels = useUiLabels();
  return (
    <CarouselNextPrimitive className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {props.children ?? labels.next}
    </CarouselNextPrimitive>
  );
}

/** Scrolls only the strip. `scrollIntoView` would also move the page around it. */
function revealInStrip(thumbnail: HTMLElement) {
  const viewport = thumbnail.closest('[data-slot="carousel-viewport"]');
  if (viewport === null) return;
  const box = thumbnail.getBoundingClientRect();
  const view = viewport.getBoundingClientRect();
  viewport.scrollLeft += Math.min(0, box.left - view.left) + Math.max(0, box.right - view.right);
  viewport.scrollTop += Math.min(0, box.top - view.top) + Math.max(0, box.bottom - view.bottom);
}

type CarouselThumbnailProps = Omit<ComponentProps<"button">, "onClick" | "ref"> & {
  /** The controller of the carousel this thumbnail pages. */
  controller: CarouselController;
  /** The page it shows, from 1. */
  page: number;
};

// Source: https://ui-sdk.dev/docs/react/components/carousel#thumbnails
export function CarouselThumbnail({ controller, page, className, ...props }: CarouselThumbnailProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const isCurrent = useSyncExternalStore(
    controller.subscribe,
    () => controller.getPage() === page,
    () => false,
  );
  useEffect(() => {
    if (isCurrent && ref.current !== null) revealInStrip(ref.current);
  }, [isCurrent]);
  return (
    <button
      aria-pressed={isCurrent}
      className={cn(
        "block min-h-6 min-w-6 pointer-coarse:min-h-11 pointer-coarse:min-w-11 w-full overflow-hidden rounded-sm border-2 border-border text-foreground transition-colors aria-pressed:border-primary",
        focusRingClass,
        className,
      )}
      data-slot="carousel-thumbnail"
      onClick={() => controller.setPage(page)}
      ref={ref}
      type="button"
      {...props}
    />
  );
}
