import useEmblaCarousel, { type UseEmblaCarouselType } from "embla-carousel-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Button, type ButtonProps } from "./button.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn } from "./utils.ts";

type CarouselOrientation = "horizontal" | "vertical";
type CarouselViewportRef = UseEmblaCarouselType[0];

type CarouselContextValue = {
  carouselRef: CarouselViewportRef;
  index: number;
  total: number;
  orientation: CarouselOrientation;
  canScrollPrev: boolean;
  canScrollNext: boolean;
  scrollPrev: () => void;
  scrollNext: () => void;
};

const CarouselContext = createContext<CarouselContextValue | null>(null);

export function useCarousel(): CarouselContextValue {
  const context = useContext(CarouselContext);
  if (context === null) {
    throw new Error("useCarousel must be used within a <Carousel />");
  }
  return context;
}

function useEmblaSync(
  emblaApi: UseEmblaCarouselType[1],
  setIndex: (index: number) => void,
  setEmblaSnaps: (count: number) => void,
) {
  useEffect(() => {
    if (emblaApi === undefined) return;
    const sync = () => {
      setIndex(emblaApi.selectedScrollSnap());
      const snaps = emblaApi.scrollSnapList().length;
      if (snaps > 0) setEmblaSnaps(snaps);
    };
    sync();
    emblaApi.on("select", sync);
    emblaApi.on("reInit", sync);
    return () => {
      emblaApi.off("select", sync);
      emblaApi.off("reInit", sync);
    };
  }, [emblaApi, setEmblaSnaps, setIndex]);
}

function useCarouselState(total: number, orientation: CarouselOrientation) {
  const [carouselRef, emblaApi] = useEmblaCarousel({
    loop: false,
    axis: orientation === "vertical" ? "y" : "x",
  });
  const [index, setIndex] = useState(0);
  const [emblaSnaps, setEmblaSnaps] = useState(0);
  const slideCount = total > 0 ? total : emblaSnaps;
  useEmblaSync(emblaApi, setIndex, setEmblaSnaps);

  const scrollPrev = useCallback(() => {
    emblaApi?.scrollPrev();
    setIndex((prev) => Math.max(0, prev - 1));
  }, [emblaApi]);

  const scrollNext = useCallback(() => {
    emblaApi?.scrollNext();
    setIndex((prev) => Math.max(0, Math.min(Math.max(1, slideCount) - 1, prev + 1)));
  }, [emblaApi, slideCount]);

  return {
    carouselRef,
    index,
    total: slideCount,
    canScrollPrev: index > 0,
    canScrollNext: index < slideCount - 1,
    scrollPrev,
    scrollNext,
  };
}

export type CarouselProps = {
  items?: readonly ReactNode[];
  label: string;
  orientation?: CarouselOrientation;
  className?: string;
  children?: ReactNode;
};

function handleCarouselKeyDown(
  event: KeyboardEvent,
  orientation: CarouselOrientation,
  scrollPrev: () => void,
  scrollNext: () => void,
) {
  const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
  const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
  if (event.key === prevKey) {
    event.preventDefault();
    scrollPrev();
  } else if (event.key === nextKey) {
    event.preventDefault();
    scrollNext();
  }
}

function CarouselLegacyItems({ items, index }: { items: readonly ReactNode[]; index: number }) {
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
          {index + 1} / {items.length}
        </span>
        <CarouselNext />
      </div>
    </>
  );
}

// Source: https://ui.shadcn.com/docs/components/base/carousel#api-reference
export function Carousel({ items, label, orientation = "horizontal", className, children }: CarouselProps) {
  const state = useCarouselState(items?.length ?? 0, orientation);
  const regionRef = useRef<HTMLElement>(null);
  const { scrollPrev, scrollNext } = state;
  const labels = useUiLabels();

  useEffect(() => {
    const element = regionRef.current;
    if (element === null) return;
    const onKeyDown = (event: KeyboardEvent) => handleCarouselKeyDown(event, orientation, scrollPrev, scrollNext);
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [orientation, scrollPrev, scrollNext]);

  return (
    <CarouselContext.Provider value={{ ...state, orientation }}>
      <section
        ref={regionRef}
        aria-label={label}
        aria-roledescription={labels.carousel}
        className={cn("grid gap-3", className)}
        data-orientation={orientation}
        data-slot="carousel"
      >
        {items !== undefined ? <CarouselLegacyItems index={state.index} items={items} /> : children}
      </section>
    </CarouselContext.Provider>
  );
}

export function CarouselContent({ className, children, ...props }: ComponentProps<"div">) {
  const { carouselRef, orientation } = useCarousel();
  return (
    <div ref={carouselRef} className="overflow-hidden rounded-md border border-border bg-surface-elevated">
      <div
        className={cn("flex", orientation === "vertical" && "flex-col", className)}
        data-slot="carousel-content"
        {...props}
      >
        {children}
      </div>
    </div>
  );
}

export function CarouselItem({ className, ...props }: ComponentProps<"div">) {
  const labels = useUiLabels();
  return (
    <div
      aria-roledescription={labels.slide}
      className={cn("min-w-0 shrink-0 basis-full p-4", className)}
      data-slot="carousel-item"
      {...props}
    />
  );
}

function CarouselStepButton({ direction, props }: { direction: "prev" | "next"; props: ButtonProps }) {
  const { canScrollPrev, canScrollNext, scrollPrev, scrollNext } = useCarousel();
  const labels = useUiLabels();
  const isPrev = direction === "prev";
  const {
    variant = "outline",
    size = "sm",
    children = isPrev ? labels.previous : labels.next,
    onClick,
    ...rest
  } = props;
  return (
    <Button
      data-slot={isPrev ? "carousel-previous" : "carousel-next"}
      disabled={isPrev ? !canScrollPrev : !canScrollNext}
      onClick={(event) => {
        if (isPrev) scrollPrev();
        else scrollNext();
        onClick?.(event);
      }}
      size={size}
      type="button"
      variant={variant}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function CarouselPrevious(props: ButtonProps) {
  return <CarouselStepButton direction="prev" props={props} />;
}

export function CarouselNext(props: ButtonProps) {
  return <CarouselStepButton direction="next" props={props} />;
}
