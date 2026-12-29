import { ChevronRight, MoreHorizontal } from "lucide-react";
import { Fragment, type ComponentProps } from "react";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/breadcrumb#api-reference
export type BreadcrumbEntry = { label: string; href?: string };

export type BreadcrumbProps = ComponentProps<"nav"> & {
  items?: readonly BreadcrumbEntry[];
};

export function BreadcrumbList({ className, ...props }: ComponentProps<"ol">) {
  return (
    <ol
      className={cn(
        "flex flex-wrap items-center gap-1.5 text-sm wrap-break-word text-muted-foreground sm:gap-2",
        className,
      )}
      data-slot="breadcrumb-list"
      {...props}
    />
  );
}

export function BreadcrumbItem({ className, ...props }: ComponentProps<"li">) {
  return (
    <li className={cn("inline-flex items-center gap-1.5", className)} data-slot="breadcrumb-item" {...props} />
  );
}

export function BreadcrumbLink({ className, children, ...props }: ComponentProps<"a">) {
  return (
    <a
      className={cn(
        "rounded-sm text-link transition-colors hover:text-link-hover hover:underline",
        focusRingClass,
        className,
      )}
      data-slot="breadcrumb-link"
      {...props}
    >
      {children}
    </a>
  );
}

export function BreadcrumbPage({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-current="page"
      aria-disabled="true"
      className={cn("font-medium text-foreground", className)}
      data-slot="breadcrumb-page"
      {...props}
    />
  );
}

export function BreadcrumbSeparator({ children, className, ...props }: ComponentProps<"li">) {
  return (
    <li
      aria-hidden="true"
      className={cn("[&>svg]:size-3.5", className)}
      data-slot="breadcrumb-separator"
      role="presentation"
      {...props}
    >
      {children ?? <ChevronRight aria-hidden="true" className="rtl:-scale-x-100" />}
    </li>
  );
}

export function BreadcrumbEllipsis({ className, ...props }: ComponentProps<"span">) {
  const labels = useUiLabels();
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex size-6 items-center justify-center text-muted-foreground", className)}
      data-slot="breadcrumb-ellipsis"
      role="presentation"
      {...props}
    >
      <MoreHorizontal aria-hidden="true" className="size-4" />
      <span className="sr-only">{labels.more}</span>
    </span>
  );
}

function renderBreadcrumbItem(item: BreadcrumbEntry, isCurrent: boolean) {
  if (item.href !== undefined && !isCurrent) {
    return <BreadcrumbLink href={item.href}>{item.label}</BreadcrumbLink>;
  }
  if (isCurrent) {
    return <BreadcrumbPage>{item.label}</BreadcrumbPage>;
  }
  return <span>{item.label}</span>;
}

export function Breadcrumb({ items, children, className, ...props }: BreadcrumbProps) {
  const labels = useUiLabels();
  return (
    <nav aria-label={labels.breadcrumb} className={className} data-slot="breadcrumb" {...props}>
      {items === undefined ? (
        children
      ) : (
        <BreadcrumbList>
          {items.map((item, index) => (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>{renderBreadcrumbItem(item, index === items.length - 1)}</BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      )}
    </nav>
  );
}
