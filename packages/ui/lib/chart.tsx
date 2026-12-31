import {
  createContext,
  useContext,
  useId,
  type ComponentProps,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "./utils.ts";

const chartPalette = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

export type ChartConfigItem = {
  label?: ReactNode;
  icon?: ComponentType;
  color?: string;
  theme?: { light: string; dark: string };
};

export type ChartConfig = Record<string, ChartConfigItem>;

const ChartContext = createContext<{ config: ChartConfig } | null>(null);

function useChart() {
  const context = useContext(ChartContext);
  if (context === null) {
    throw new Error("Chart subcomponents must be used within a <ChartContainer />");
  }
  return context;
}

function sanitizeToken(value: string): string {
  return value.replaceAll(/[^a-zA-Z0-9_-]/g, "");
}

function buildThemeRules(entries: readonly [string, ChartConfigItem][], mode: "light" | "dark"): string {
  return entries
    .map(([key, item]) => {
      const color = item.theme?.[mode] ?? item.color;
      return color === undefined ? "" : `--color-${sanitizeToken(key)}: ${color};`;
    })
    .filter(Boolean)
    .join(" ");
}

export function ChartStyle({ id, config }: { id: string; config: ChartConfig }) {
  const entries = Object.entries(config).filter(
    ([, item]) => item.color !== undefined || item.theme !== undefined,
  );
  if (entries.length === 0) return null;
  const safeId = sanitizeToken(id);
  const light = buildThemeRules(entries, "light");
  const dark = buildThemeRules(entries, "dark");
  return (
    <style>{`[data-chart="${safeId}"] { ${light} } html[data-theme="dark"] [data-chart="${safeId}"] { ${dark} }`}</style>
  );
}

export function ChartContainer({
  id,
  config,
  className,
  style,
  children,
  ...props
}: ComponentProps<"div"> & { config: ChartConfig; children: ReactNode }) {
  const reactId = useId();
  const chartId = sanitizeToken(id ?? `chart-${reactId}`);
  return (
    <ChartContext.Provider value={{ config }}>
      <div
        className={cn("flex aspect-video w-full justify-center text-xs", className)}
        data-chart={chartId}
        data-slot="chart"
        style={style}
        {...props}
      >
        <ChartStyle config={config} id={chartId} />
        <ResponsiveContainer minWidth={0}>{children}</ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

export const ChartTooltip = Tooltip;
export const ChartLegend = Legend;

type ChartTooltipEntry = {
  dataKey?: string | number;
  name?: string | number;
  value?: string | number | readonly (string | number)[];
  color?: string;
};

function TooltipRow({
  entry,
  itemConfig,
  hideIndicator,
}: {
  entry: ChartTooltipEntry;
  itemConfig: ChartConfigItem | undefined;
  hideIndicator: boolean;
}) {
  const itemLabel = itemConfig?.label ?? entry.name ?? String(entry.dataKey ?? "");
  const dotStyle: CSSProperties | undefined =
    entry.color === undefined ? undefined : { backgroundColor: entry.color };
  const valueText = Array.isArray(entry.value) ? entry.value.join(", ") : String(entry.value ?? "");
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {!hideIndicator && (
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" style={dotStyle} />
        )}
        <span>{itemLabel}</span>
      </span>
      <span className="font-mono font-medium tabular-nums text-foreground">{valueText}</span>
    </div>
  );
}

export function ChartTooltipContent({
  active,
  payload,
  label,
  hideLabel = false,
  hideIndicator = false,
  className,
}: {
  active?: boolean;
  payload?: readonly ChartTooltipEntry[];
  label?: ReactNode;
  hideLabel?: boolean;
  hideIndicator?: boolean;
  className?: string;
}) {
  const { config } = useChart();
  if (!active || payload === undefined || payload.length === 0) return null;
  return (
    <div
      className={cn(
        "grid min-w-32 gap-1.5 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-sm",
        className,
      )}
      data-slot="chart-tooltip-content"
    >
      {!hideLabel && label !== undefined && <div className="font-medium text-foreground">{label}</div>}
      <div className="grid gap-1">
        {payload.map((entry, idx) => {
          const key = String(entry.dataKey ?? entry.name ?? idx);
          return <TooltipRow key={key} entry={entry} hideIndicator={hideIndicator} itemConfig={config[key]} />;
        })}
      </div>
    </div>
  );
}

type ChartLegendEntry = {
  dataKey?: string | number;
  value?: string;
  color?: string;
};

function LegendSwatch({
  Icon,
  color,
  hideIcon,
}: {
  Icon: ComponentType | undefined;
  color: string | undefined;
  hideIcon: boolean;
}) {
  if (hideIcon) return null;
  if (Icon !== undefined) return <Icon />;
  const swatchStyle: CSSProperties | undefined = color === undefined ? undefined : { backgroundColor: color };
  return <span aria-hidden="true" className="size-2 shrink-0 rounded-xs bg-primary" style={swatchStyle} />;
}

export function ChartLegendContent({
  payload,
  hideIcon = false,
  className,
}: {
  payload?: readonly ChartLegendEntry[];
  hideIcon?: boolean;
  className?: string;
}) {
  const { config } = useChart();
  if (payload === undefined || payload.length === 0) return null;
  return (
    <div
      className={cn("flex flex-wrap items-center justify-center gap-4 pt-3 text-xs", className)}
      data-slot="chart-legend-content"
    >
      {payload.map((entry, idx) => {
        const key = String(entry.dataKey ?? entry.value ?? idx);
        const itemConfig = config[key];
        return (
          <div key={key} className="flex items-center gap-1.5 text-muted-foreground">
            <LegendSwatch color={entry.color} hideIcon={hideIcon} Icon={itemConfig?.icon} />
            <span>{itemConfig?.label ?? entry.value ?? key}</span>
          </div>
        );
      })}
    </div>
  );
}

// Source: https://ui.shadcn.com/docs/components/base/chart#api-reference
export function Chart({ title, series }: { title: string; series: readonly { label: string; value: number }[] }) {
  const data = series.map((point, index) => ({
    label: point.label,
    value: point.value,
    fill: chartPalette[index % chartPalette.length] ?? "var(--chart-1)",
  }));
  return (
    <figure className="rounded-md border border-border bg-surface-elevated p-4" data-slot="chart">
      <figcaption className="mb-3 text-sm font-medium text-foreground">{title}</figcaption>
      <div
        className="overflow-x-auto"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users scroll a wide chart by focusing it. https://github.com/Neumaan/Lectern/blob/stage/.scratch/phase-6-accounts-and-access/issues/33-keyboard-scroll-areas.md
        tabIndex={0}
      >
        <BarChart data={data} height={180} width={360}>
          <XAxis dataKey="label" fontSize={12} stroke="var(--muted-foreground)" />
          <YAxis fontSize={12} stroke="var(--muted-foreground)" />
          <Tooltip />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} />
        </BarChart>
      </div>
    </figure>
  );
}
