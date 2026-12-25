import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  Info,
  Table2,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import type { DataHealthIssue } from "@/lib/stats/data-health";
import {
  formatCount,
  formatPercentagePointDelta,
} from "@/lib/stats/format";
import { cn } from "@/lib/utils";

export const METRIC_TOOLTIPS = {
  ao5: "Average of the middle 3 solves from your last 5; the best and worst are dropped.",
  ao12: "Average of the middle 10 solves from your last 12; the best and worst are dropped.",
  ao50: "Average of the middle 48 solves from your last 50; the best and worst are dropped.",
  ao100:
    "Average of the middle 98 solves from your last 100; the best and worst are dropped.",
  mo3: "Mean of your last 3 solves; every solve counts.",
  p90: "90th percentile: 90% of attempts were at or below this value.",
  iqr: "Interquartile range (p75 − p25): the spread of the middle half of attempts.",
  cv: "Coefficient of variation: standard deviation divided by the mean. Lower means more consistent.",
  trueRetention:
    "Share of reviews answered correctly without revealing the answer.",
  matureRetention:
    "Retention on reviews that have reached a mature interval.",
  hintRate:
    "Share of algorithm attempts where the hint was revealed before answering.",
  cleanRoundProb:
    "Estimated chance of completing a round cleanly without hints across the selected targets.",
  tailLoss:
    "Extra time spent in the slowest attempts (p90) compared with the median.",
} as const;

export type MetricTooltipKey = keyof typeof METRIC_TOOLTIPS;

export type MetricDeltaFormat = "percent" | "pp" | "count";

export interface MetricCompare {
  baselineValue: string;
  baselineLabel?: string;
  deltaText?: string;
  deltaNumeric?: number | null;
  deltaThreshold?: number;
  lowerIsBetter?: boolean;
  currentN?: number;
  baselineN?: number;
}

function formatMetricDelta(
  delta: number,
  format: MetricDeltaFormat,
): string {
  if (format === "pp") return formatPercentagePointDelta(delta);
  if (format === "count") {
    const rounded = Math.round(delta);
    const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
    return `${sign}${Math.abs(rounded)}`;
  }
  const rounded = Number(delta.toFixed(1));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${Math.abs(rounded).toFixed(1)}%`;
}

export function MetricCard({
  label,
  value,
  hint,
  delta,
  deltaLabel,
  deltaFormat = "percent",
  sampleCount,
  compare,
  tooltip,
  metricKey,
  lowerIsBetter = false,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  delta?: number | null;
  deltaLabel?: string;
  deltaFormat?: MetricDeltaFormat;
  sampleCount?: number;
  compare?: MetricCompare | null;
  tooltip?: string;
  metricKey?: MetricTooltipKey;
  lowerIsBetter?: boolean;
  icon?: LucideIcon;
}) {
  const compareDelta = compare?.deltaNumeric;
  const useCompareDelta =
    compare !== null &&
    compare !== undefined &&
    compareDelta !== null &&
    compareDelta !== undefined &&
    Number.isFinite(compareDelta);
  const activeDelta = useCompareDelta ? compareDelta : delta;
  const activeLowerIsBetter = useCompareDelta
    ? (compare.lowerIsBetter ?? lowerIsBetter)
    : lowerIsBetter;
  const hasDelta =
    activeDelta !== null &&
    activeDelta !== undefined &&
    Number.isFinite(activeDelta);
  const flatThreshold = useCompareDelta
    ? (compare.deltaThreshold ?? 0.0001)
    : deltaFormat === "pp"
      ? 0.05
      : 0.5;
  const isFlat = !hasDelta || Math.abs(activeDelta) < flatThreshold;
  const improving = hasDelta
    ? isFlat
      ? null
      : activeLowerIsBetter
        ? activeDelta < 0
        : activeDelta > 0
    : null;
  const DeltaIcon =
    !hasDelta || isFlat
      ? ArrowRight
      : activeDelta > 0
        ? ArrowUpRight
        : ArrowDownRight;
  const tooltipText = tooltip ?? (metricKey ? METRIC_TOOLTIPS[metricKey] : undefined);
  const hasCompareCounts =
    compare?.currentN !== undefined && compare?.baselineN !== undefined;

  return (
    <Card className="min-w-0 h-full">
      <CardContent className="flex h-full flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-1">
              <div className="min-w-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {label}
              </div>
              {tooltipText && (
                <HoverCard openDelay={150} closeDelay={100}>
                  <HoverCardTrigger asChild>
                    <button
                      type="button"
                      aria-label={`About ${label}`}
                      title={tooltipText}
                      className="-my-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Info className="size-3" />
                    </button>
                  </HoverCardTrigger>
                  <HoverCardContent
                    align="start"
                    className="w-64 text-xs leading-relaxed"
                  >
                    {tooltipText}
                  </HoverCardContent>
                </HoverCard>
              )}
            </div>
            {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
          </div>
          <div className="mt-2 truncate text-2xl font-semibold tabular-nums">
            {value}
          </div>
        </div>
        <div className="mt-2 flex min-h-4 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {compare ? (
            <>
              {(hasDelta || compare.deltaText) && (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 font-medium tabular-nums",
                    improving === true && "text-emerald-600 dark:text-emerald-400",
                    improving === false && "text-rose-600 dark:text-rose-400",
                  )}
                >
                  <DeltaIcon className="size-3" aria-hidden="true" />
                  <span>
                    {compare.deltaText ??
                      (hasDelta ? formatMetricDelta(activeDelta, deltaFormat) : "--")}
                  </span>
                  <span className="sr-only">
                    {improving === true
                      ? " (improved)"
                      : improving === false
                        ? " (worsened)"
                        : " (unchanged)"}
                  </span>
                </span>
              )}
              <span
                className="truncate tabular-nums"
                title={compare.baselineLabel ?? `Baseline ${compare.baselineValue}`}
              >
                vs {compare.baselineValue}
              </span>
              {hasCompareCounts ? (
                <Badge tone="neutral" className="px-1.5 py-0 text-[10px] tabular-nums">
                  nA={formatCount(compare.currentN as number)} vs nB=
                  {formatCount(compare.baselineN as number)}
                </Badge>
              ) : (
                sampleCount !== undefined && (
                  <Badge tone="neutral" className="px-1.5 py-0 text-[10px] tabular-nums">
                    n={formatCount(sampleCount)}
                  </Badge>
                )
              )}
            </>
          ) : (
            <>
              {hasDelta && (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 font-medium",
                    improving === true && "text-emerald-600 dark:text-emerald-400",
                    improving === false && "text-rose-600 dark:text-rose-400",
                  )}
                >
                  <DeltaIcon className="size-3" aria-hidden="true" />
                  <span>{formatMetricDelta(activeDelta, deltaFormat)}</span>
                  <span className="sr-only">
                    {improving === true
                      ? " (improved)"
                      : improving === false
                        ? " (worsened)"
                        : " (unchanged)"}
                  </span>
                </span>
              )}
              {sampleCount !== undefined && (
                <Badge tone="neutral" className="px-1.5 py-0 text-[10px] tabular-nums">
                  n={formatCount(sampleCount)}
                </Badge>
              )}
              {(deltaLabel || hint) && (
                <span className="truncate" title={deltaLabel ?? hint}>
                  {deltaLabel ?? hint}
                </span>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function InsightCard({
  metric,
  headline,
  detail,
  deltaLabel,
  currentN,
  previousN,
  caveat,
  tone = "info",
  className,
}: {
  metric: string;
  headline: string;
  detail?: string;
  deltaLabel: string;
  currentN?: number;
  previousN?: number;
  caveat?: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  className?: string;
}) {
  return (
    <Card className={cn("h-full", className)}>
      <CardContent className="flex h-full flex-col gap-1.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {metric}
          </span>
          <Badge tone={tone}>{deltaLabel}</Badge>
        </div>
        <p className="text-sm font-medium">{headline}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
        {(currentN !== undefined || previousN !== undefined) && (
          <p className="text-[11px] text-muted-foreground">
            n={currentN ?? 0} vs {previousN ?? 0}
          </p>
        )}
        {caveat && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300">
            {caveat}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function ChartTableToggle({
  value,
  onChange,
  className,
}: {
  value: "chart" | "table";
  onChange: (value: "chart" | "table") => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Chart view"
      className={cn(
        "inline-flex h-7 items-center rounded-md border bg-muted/50 p-0.5 text-xs",
        className,
      )}
    >
      <button
        type="button"
        aria-label="View as chart"
        aria-pressed={value === "chart"}
        onClick={() => onChange("chart")}
        className={cn(
          "inline-flex h-6 items-center gap-1 rounded px-2 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          value === "chart"
            ? "bg-background text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <BarChart3 className="size-3" />
        Chart
      </button>
      <button
        type="button"
        aria-label="View as table"
        aria-pressed={value === "table"}
        onClick={() => onChange("table")}
        className={cn(
          "inline-flex h-6 items-center gap-1 rounded px-2 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          value === "table"
            ? "bg-background text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Table2 className="size-3" />
        Table
      </button>
    </div>
  );
}

export interface ChartTableColumn<T> {
  header: string;
  accessor: (row: T) => string;
}

export interface ChartTableData<T> {
  columns: ChartTableColumn<T>[];
  rows: T[];
}

export function ChartCard<T = unknown>({
  title,
  description,
  action,
  children,
  className,
  tableData,
  sampleCount,
  minSample,
  minSampleHref,
  minSampleActionLabel = "Open timer",
  defaultView = "chart",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  tableData?: ChartTableData<T>;
  sampleCount?: number;
  minSample?: { actual: number; required: number };
  minSampleHref?: string;
  minSampleActionLabel?: string;
  defaultView?: "chart" | "table";
}) {
  const [view, setView] = useState<"chart" | "table">(defaultView);
  const insufficient =
    minSample !== undefined && minSample.actual < minSample.required;
  const effectiveView = tableData && view === "table" ? "table" : "chart";

  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-4 pb-2">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-sm">{title}</CardTitle>
          {description && (
            <CardDescription className="text-xs">{description}</CardDescription>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {sampleCount !== undefined && (
            <Badge tone="neutral" className="tabular-nums">
              n={formatCount(sampleCount)}
            </Badge>
          )}
          {tableData && (
            <ChartTableToggle value={effectiveView} onChange={setView} />
          )}
          {action}
        </div>
      </CardHeader>
      <CardContent className="p-4 pt-2">
        {insufficient && minSample ? (
          <div
            role="status"
            className="flex h-60 flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 text-center"
          >
            <p className="text-sm font-medium">Not enough data yet</p>
            <p className="text-xs text-muted-foreground">
              Need ≥ {formatCount(minSample.required)} samples (currently{" "}
              {formatCount(minSample.actual)}).
            </p>
            {minSampleHref && (
              <Button asChild variant="outline" size="sm" className="mt-2">
                <Link to={minSampleHref}>{minSampleActionLabel}</Link>
              </Button>
            )}
          </div>
        ) : tableData && effectiveView === "table" ? (
          <div className="max-h-72 overflow-auto rounded-lg border">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{title}</caption>
              <thead className="sticky top-0 border-b bg-muted/95 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  {tableData.columns.map((column, index) => (
                    <th
                      key={`${column.header}-${index}`}
                      scope="col"
                      className="px-3 py-2 font-medium"
                    >
                      {column.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {tableData.rows.length > 0 ? (
                  tableData.rows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="hover:bg-muted/30">
                      {tableData.columns.map((column, columnIndex) => (
                        <td
                          key={`${column.header}-${columnIndex}`}
                          className="px-3 py-1.5 align-top tabular-nums"
                        >
                          {column.accessor(row)}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={Math.max(1, tableData.columns.length)}
                      className="px-3 py-6 text-center text-muted-foreground"
                    >
                      No rows.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center",
        className,
      )}
    >
      {Icon && <Icon className="size-5 text-muted-foreground" />}
      {title && <p className="text-sm font-medium">{title}</p>}
      {description && (
        <p className="max-w-md text-xs text-muted-foreground">{description}</p>
      )}
      {action}
    </div>
  );
}

export function EmptyStateWithTrainerLink({
  icon,
  title,
  message,
  to,
  actionLabel = "Open trainer",
  className,
}: {
  icon?: LucideIcon;
  title?: string;
  message: string;
  to: string;
  actionLabel?: string;
  className?: string;
}) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      description={message}
      className={className}
      action={
        <Button asChild variant="outline" size="sm" className="mt-1">
          <Link to={to}>{actionLabel}</Link>
        </Button>
      }
    />
  );
}

export function EmptyChart({
  message,
  icon: Icon,
}: {
  message: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex h-60 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground">
      {Icon && <Icon className="size-5" />}
      <p className="max-w-xs px-4">{message}</p>
    </div>
  );
}

export function DataHealthBanner({
  issues,
  className,
}: {
  issues: readonly DataHealthIssue[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();

  if (issues.length === 0) return null;

  const warningCount = issues.filter(
    (issue) => issue.severity === "warning",
  ).length;
  const infoCount = issues.length - warningCount;

  return (
    <div
      className={cn(
        "rounded-lg border bg-card text-sm shadow-xs",
        warningCount > 0 ? "border-amber-600/40" : "border-sky-600/30",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <TriangleAlert
          className={cn(
            "size-4 shrink-0",
            warningCount > 0
              ? "text-amber-600 dark:text-amber-400"
              : "text-sky-600 dark:text-sky-400",
          )}
        />
        <span className="font-medium">Data health</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {warningCount > 0 && (
            <Badge tone="warning">
              {warningCount} warning{warningCount === 1 ? "" : "s"}
            </Badge>
          )}
          {infoCount > 0 && <Badge tone="info">{infoCount} info</Badge>}
        </span>
        <ChevronDown
          className={cn(
            "ml-auto size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <ul id={detailsId} className="space-y-2 border-t px-3 py-2">
          {issues.map((issue, index) => (
            <li key={`${issue.module}-${issue.title}-${index}`} className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={issue.severity === "warning" ? "warning" : "info"}>
                  {issue.severity}
                </Badge>
                <span className="font-medium">{issue.title}</span>
                <span className="text-xs text-muted-foreground">
                  ({issue.module})
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{issue.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tone === "neutral" && "border-border bg-muted/50 text-muted-foreground",
        tone === "success" &&
          "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        tone === "warning" &&
          "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        tone === "danger" &&
          "border-rose-600/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
        tone === "info" &&
          "border-sky-600/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ProgressBar({
  value,
  className,
}: {
  value: number | null;
  className?: string;
}) {
  const percent = value === null ? 0 : Math.min(100, Math.max(0, value * 100));
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-muted", className)}>
      <div
        className="h-full rounded-full bg-primary transition-[width]"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
