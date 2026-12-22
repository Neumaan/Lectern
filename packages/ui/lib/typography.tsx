import type { ReactNode } from "react";
import { cn } from "./utils.ts";

export type TypographyVariant =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "body"
  | "p"
  | "blockquote"
  | "code"
  | "lead"
  | "large"
  | "small"
  | "muted"
  | "caption";

const typographyClasses: Record<TypographyVariant, string> = {
  h1: "text-3xl font-semibold tracking-tight text-foreground",
  h2: "text-2xl font-semibold tracking-tight text-foreground",
  h3: "text-lg font-semibold text-foreground",
  h4: "text-base font-semibold tracking-tight text-foreground",
  body: "text-base leading-relaxed text-foreground",
  p: "text-base leading-relaxed text-foreground",
  blockquote: "border-s-2 border-border-strong ps-4 text-base italic text-muted-foreground",
  code: "rounded-sm border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground",
  lead: "text-lg leading-relaxed text-muted-foreground",
  large: "text-lg font-semibold text-foreground",
  small: "text-sm leading-none font-medium text-foreground",
  muted: "text-sm text-muted-foreground",
  caption: "text-xs text-muted-foreground",
};

const typographyTags = {
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h4",
  body: "p",
  p: "p",
  blockquote: "blockquote",
  code: "code",
  lead: "p",
  large: "div",
  small: "small",
  muted: "p",
  caption: "span",
} as const satisfies Record<TypographyVariant, string>;

export function Typography({
  variant = "body",
  children,
  className,
}: {
  variant?: TypographyVariant;
  children: ReactNode;
  className?: string;
}) {
  const Tag = typographyTags[variant];
  return (
    <Tag className={cn(typographyClasses[variant], className)} data-slot="typography" data-variant={variant}>
      {children}
    </Tag>
  );
}
