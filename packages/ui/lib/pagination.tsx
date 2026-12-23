import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import type { ComponentProps } from "react";
import { buttonVariants } from "./button.tsx";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/pagination#api-reference
export type PaginationProps = ComponentProps<"nav"> & {
  page?: number;
  totalPages?: number;
  onPageChange?: (next: number) => void;
};

export function PaginationContent({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul className={cn("flex flex-row items-center gap-1", className)} data-slot="pagination-content" {...props} />
  );
}

export function PaginationItem(props: ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

export type PaginationLinkProps = ComponentProps<"a"> & {
  isActive?: boolean;
  size?: "icon" | "default" | "sm" | "lg";
};

export function PaginationLink({
  className,
  isActive = false,
  size = "icon",
  children,
  ...props
}: PaginationLinkProps) {
  return (
    <a
      aria-current={isActive ? "page" : undefined}
      className={cn(buttonVariants({ variant: isActive ? "outline" : "ghost", size }), className)}
      data-active={isActive ? "" : undefined}
      data-slot="pagination-link"
      {...props}
    >
      {children}
    </a>
  );
}

export function PaginationPrevious({ className, ...props }: ComponentProps<typeof PaginationLink>) {
  return (
    <PaginationLink
      aria-label="Go to previous page"
      className={cn("gap-1 px-2.5 sm:ps-2.5", className)}
      data-slot="pagination-previous"
      size="default"
      {...props}
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      <span className="hidden sm:block">Previous</span>
    </PaginationLink>
  );
}

export function PaginationNext({ className, ...props }: ComponentProps<typeof PaginationLink>) {
  return (
    <PaginationLink
      aria-label="Go to next page"
      className={cn("gap-1 px-2.5 sm:pe-2.5", className)}
      data-slot="pagination-next"
      size="default"
      {...props}
    >
      <span className="hidden sm:block">Next</span>
      <ChevronRight aria-hidden="true" className="size-4" />
    </PaginationLink>
  );
}

export function PaginationEllipsis({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex size-9 items-center justify-center text-muted-foreground", className)}
      data-slot="pagination-ellipsis"
      {...props}
    >
      <MoreHorizontal aria-hidden="true" className="size-4" />
      <span className="sr-only">More pages</span>
    </span>
  );
}

function MonolithicPagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
}) {
  return (
    <>
      <button
        className={buttonVariants({ variant: "outline", size: "sm" })}
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        type="button"
      >
        Previous
      </button>
      <span className="px-2 text-sm tabular-nums text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <button
        className={buttonVariants({ variant: "outline", size: "sm" })}
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        type="button"
      >
        Next
      </button>
    </>
  );
}

export function Pagination({ page, totalPages, onPageChange, children, className, ...props }: PaginationProps) {
  const navClass = cn("inline-flex items-center justify-center gap-2", className);
  if (page !== undefined && totalPages !== undefined && onPageChange !== undefined) {
    return (
      <nav aria-label="Pagination" className={navClass} data-slot="pagination" {...props}>
        <MonolithicPagination onPageChange={onPageChange} page={page} totalPages={totalPages} />
      </nav>
    );
  }
  return (
    <nav aria-label="Pagination" className={navClass} data-slot="pagination" {...props}>
      {children}
    </nav>
  );
}
