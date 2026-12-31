import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./button.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn } from "./utils.ts";

export type CodeBlockProps = {
  code: string;
  language?: string;
  filename?: string;
  showLineNumbers?: boolean;
  copyable?: boolean;
  className?: string;
};

function CodeLines({ code, showLineNumbers }: { code: string; showLineNumbers: boolean }) {
  if (!showLineNumbers) return <code>{code}</code>;
  const lines = code.split("\n");
  return (
    <code className="grid">
      {lines.map((line, index) => (
        <span key={index} className="table-row">
          <span
            aria-hidden="true"
            className="table-cell pe-4 text-end text-muted-foreground select-none tabular-nums"
          >
            {index + 1}
          </span>
          <span className="table-cell">{line || " "}</span>
        </span>
      ))}
    </code>
  );
}

function CopyCodeButton({ code }: { code: string }) {
  const labels = useUiLabels();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (typeof navigator === "undefined" || navigator.clipboard === undefined) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Button
      aria-label={copied ? labels.copied : labels.copyCode}
      className="h-7 gap-1 px-2 text-xs"
      onClick={() => void handleCopy()}
      size="xs"
      type="button"
      variant="ghost"
    >
      {copied ? (
        <Check aria-hidden="true" className="size-3.5" />
      ) : (
        <Copy aria-hidden="true" className="size-3.5" />
      )}
      <output aria-live="polite">{copied ? labels.copied : labels.copy}</output>
    </Button>
  );
}

function CodeBlockHeader({
  code,
  filename,
  language,
  showCopy,
}: {
  code: string;
  filename?: string;
  language?: string;
  showCopy: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        {filename !== undefined && (
          <span className="truncate font-mono text-xs font-medium text-foreground">{filename}</span>
        )}
        {language !== undefined && <span className="text-xs text-muted-foreground uppercase">{language}</span>}
      </div>
      {showCopy && <CopyCodeButton code={code} />}
    </div>
  );
}

function SimpleCodeBlock({ code, language, className }: Pick<CodeBlockProps, "code" | "language" | "className">) {
  return (
    <pre
      className={cn(
        "overflow-x-auto rounded-md border border-border bg-surface-sunken p-3 font-mono text-xs text-foreground",
        className,
      )}
      data-language={language}
      data-slot="code-block"
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users scroll a wide code block by focusing it. https://github.com/Neumaan/Lectern/blob/stage/.scratch/phase-6-accounts-and-access/issues/33-keyboard-scroll-areas.md
      tabIndex={0}
    >
      <code>{code}</code>
    </pre>
  );
}

function FramedCodeBlock({
  code,
  language,
  filename,
  showLineNumbers,
  showCopy,
  className,
}: CodeBlockProps & { showLineNumbers: boolean; showCopy: boolean }) {
  return (
    <div
      className={cn("overflow-hidden rounded-md border border-border bg-surface-sunken", className)}
      data-slot="code-block-frame"
    >
      {(filename !== undefined || showCopy) && (
        <CodeBlockHeader
          code={code}
          showCopy={showCopy}
          {...(filename === undefined ? {} : { filename })}
          {...(language === undefined ? {} : { language })}
        />
      )}
      <pre
        className="overflow-x-auto p-3 font-mono text-xs text-foreground"
        data-language={language}
        data-slot="code-block"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users scroll a wide code block by focusing it. https://github.com/Neumaan/Lectern/blob/stage/.scratch/phase-6-accounts-and-access/issues/33-keyboard-scroll-areas.md
        tabIndex={0}
      >
        <CodeLines code={code} showLineNumbers={showLineNumbers} />
      </pre>
    </div>
  );
}

export function CodeBlock({ showLineNumbers = false, copyable, ...props }: CodeBlockProps) {
  const showCopy = copyable ?? props.filename !== undefined;
  const enhanced = props.filename !== undefined || showLineNumbers || showCopy;
  if (!enhanced) {
    return <SimpleCodeBlock {...props} />;
  }
  return <FramedCodeBlock {...props} showCopy={showCopy} showLineNumbers={showLineNumbers} />;
}
