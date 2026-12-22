import type { ComponentProps } from "react";
import { cn } from "./utils.ts";

export {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
  type AvatarProps,
  type AvatarSize,
} from "./avatar.tsx";
export { Badge, badgeVariants, type BadgeProps } from "./badge.tsx";
export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card.tsx";
export { CodeBlock, type CodeBlockProps } from "./code-block.tsx";
export { DataTable, type DataTableColumn, type DataTableProps } from "./data-table.tsx";
export {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
  itemVariants,
  type ItemProps,
} from "./item.tsx";
export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "./table.tsx";
export { Typography, type TypographyVariant } from "./typography.tsx";

export function AspectRatio({
  ratio,
  className,
  style,
  children,
  ...props
}: ComponentProps<"div"> & { ratio: number }) {
  return (
    <div
      className={cn("relative w-full overflow-hidden", className)}
      data-slot="aspect-ratio"
      style={{ aspectRatio: String(ratio), ...style }}
      {...props}
    >
      {children}
    </div>
  );
}

export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground",
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

export function KbdGroup({ className, ...props }: ComponentProps<"kbd">) {
  return <kbd className={cn("inline-flex items-center gap-1", className)} data-slot="kbd-group" {...props} />;
}

export function Marker({
  author,
  className,
  children,
  ...props
}: ComponentProps<"mark"> & { author: "ai" | "guest" }) {
  const styles =
    author === "ai"
      ? "border-s-2 border-author-ai-edge bg-author-ai-soft text-foreground"
      : "border-s-2 border-author-guest bg-author-guest-soft text-foreground";
  return (
    <mark
      className={cn("rounded-sm px-1.5 py-0.5", styles, className)}
      data-author={author}
      data-slot="marker"
      {...props}
    >
      {children}
    </mark>
  );
}
