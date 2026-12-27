import { ArrowDown, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatCopy, formatDateTime } from "@acme/config";
import { Button } from "./button.tsx";
import { useUiLabels, useUiLocalization } from "./ui-kit.tsx";
import { cn } from "./utils.ts";

export function Attachment({ name, meta, onRemove }: { name: string; meta?: string; onRemove?: () => void }) {
  const labels = useUiLabels();
  return (
    <div
      className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-foreground"
      data-slot="attachment"
    >
      <Paperclip aria-hidden="true" className="size-4 text-muted-foreground" />
      <span className="font-medium">{name}</span>
      {meta !== undefined && <span className="text-xs text-muted-foreground">{meta}</span>}
      {onRemove !== undefined && (
        <Button
          aria-label={formatCopy(labels.removeItem, { name })}
          className="size-5 rounded-sm p-0"
          onClick={onRemove}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      )}
    </div>
  );
}

export function Bubble({
  tone = "owner",
  children,
  className,
}: {
  tone?: "owner" | "ai" | "guest";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    owner: "bg-surface-elevated border-border text-foreground",
    ai: "bg-author-ai-soft border-author-ai-edge text-foreground",
    guest: "bg-author-guest-soft border-author-guest text-foreground",
  } as const;
  return (
    <div className={cn("rounded-lg border px-3.5 py-2.5 text-sm", tones[tone], className)} data-slot="bubble">
      {children}
    </div>
  );
}

export function Message({
  sender,
  children,
  tone = "owner",
  timestamp,
  avatar,
  actions,
}: {
  sender: string;
  children: ReactNode;
  tone?: "owner" | "ai" | "guest";
  timestamp?: Date;
  avatar?: ReactNode;
  actions?: ReactNode;
}) {
  const labels = useUiLabels();
  const hasHeaderMeta = timestamp !== undefined || avatar !== undefined;
  return (
    <article aria-label={formatCopy(labels.messageFrom, { sender })} className="grid gap-1" data-slot="message">
      {hasHeaderMeta ? (
        <div className="flex items-center gap-2">
          {avatar}
          <span className="text-xs font-medium text-muted-foreground">{sender}</span>
          {timestamp !== undefined && <MessageTime timestamp={timestamp} />}
        </div>
      ) : (
        <span className="text-xs font-medium text-muted-foreground">{sender}</span>
      )}
      <Bubble tone={tone}>{children}</Bubble>
      {actions !== undefined && <div className="flex items-center gap-1 pt-0.5">{actions}</div>}
    </article>
  );
}

function MessageTime({ timestamp }: { timestamp: Date }) {
  const localization = useUiLocalization();
  return (
    <time className="text-xs tabular-nums text-muted-foreground" dateTime={timestamp.toISOString()}>
      {formatDateTime(timestamp, localization)}
    </time>
  );
}

function useStickyScroll(autoScroll: boolean, content: ReactNode) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showJump, setShowJump] = useState(false);

  const scrollToBottom = () => {
    const element = scrollRef.current;
    if (element === null) return;
    element.scrollTop = element.scrollHeight;
    setShowJump(false);
  };

  useEffect(() => {
    if (!autoScroll || showJump) return;
    const element = scrollRef.current;
    if (element !== null) element.scrollTop = element.scrollHeight;
  }, [autoScroll, content, showJump]);

  const handleScroll = () => {
    const element = scrollRef.current;
    if (element === null) return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight <= 24;
    setShowJump(!nearBottom);
  };

  return { scrollRef, showJump, scrollToBottom, handleScroll };
}

export function MessageScroller({
  children,
  className,
  autoScroll = true,
}: {
  children: ReactNode;
  className?: string;
  autoScroll?: boolean;
}) {
  const { scrollRef, showJump, scrollToBottom, handleScroll } = useStickyScroll(autoScroll, children);
  const labels = useUiLabels();
  return (
    <div
      ref={scrollRef}
      aria-label={labels.messages}
      className={cn(
        "flex max-h-80 flex-col gap-3 overflow-y-auto rounded-md border border-border bg-background p-3",
        className,
      )}
      data-slot="message-scroller"
      onScroll={handleScroll}
      role="log"
    >
      {children}
      {showJump && (
        <div className="sticky bottom-1 self-end">
          <Button onClick={scrollToBottom} size="xs" type="button" variant="secondary">
            <ArrowDown aria-hidden="true" className="size-3.5" />
            <span>{labels.jumpToLatest}</span>
          </Button>
        </div>
      )}
    </div>
  );
}

export function Questionnaire({
  question,
  options,
  onAnswer,
  description,
  selectedValue,
}: {
  question: string;
  options: readonly string[];
  onAnswer: (choice: string) => void;
  description?: string;
  selectedValue?: string;
}) {
  return (
    <fieldset
      className="grid gap-2 rounded-md border border-border bg-surface-elevated p-4"
      data-slot="questionnaire"
    >
      <legend className="text-sm font-medium text-foreground">{question}</legend>
      {description !== undefined && <p className="text-xs text-muted-foreground">{description}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const isSelected = selectedValue === option;
          return (
            <Button
              key={option}
              {...(selectedValue === undefined ? {} : { "aria-pressed": isSelected })}
              onClick={() => onAnswer(option)}
              size="sm"
              type="button"
              variant={isSelected ? "default" : "outline"}
            >
              {option}
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
}

export type TraceStep = {
  id: string;
  label: string;
  status: string;
  durationMs?: number;
  icon?: ReactNode;
  details?: ReactNode;
};

function TraceDuration({ durationMs }: { durationMs: number }) {
  const { locale } = useUiLocalization();
  const duration = new Intl.NumberFormat(locale, { style: "unit", unit: "millisecond", unitDisplay: "narrow" });
  return <span>{duration.format(durationMs)}</span>;
}

function TraceStepItem({ step }: { step: TraceStep }) {
  const labels = useUiLabels();
  const hasExtra = step.durationMs !== undefined || step.icon !== undefined || step.details !== undefined;
  if (!hasExtra) {
    return (
      <li className="flex items-center justify-between gap-2">
        <span className="text-foreground">{step.label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{step.status}</span>
      </li>
    );
  }
  return (
    <li className="grid gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-foreground">
          {step.icon}
          <span>{step.label}</span>
        </span>
        <span className="inline-flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
          {step.durationMs !== undefined && <TraceDuration durationMs={step.durationMs} />}
          <span>{step.status}</span>
        </span>
      </div>
      {step.details !== undefined && (
        <details className="rounded-sm border border-border bg-surface-elevated px-2 py-1 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">{labels.details}</summary>
          <div className="pt-1">{step.details}</div>
        </details>
      )}
    </li>
  );
}

export function Trace({ steps }: { steps: readonly TraceStep[] }) {
  const labels = useUiLabels();
  return (
    <ol
      aria-label={labels.trace}
      className="grid gap-1.5 rounded-md border border-border bg-surface p-3 text-sm"
      data-slot="trace"
    >
      {steps.map((step) => (
        <TraceStepItem key={step.id} step={step} />
      ))}
    </ol>
  );
}
