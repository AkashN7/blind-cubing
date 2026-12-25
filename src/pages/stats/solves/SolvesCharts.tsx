import type { ReactNode } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import type {
  MemoExecScatterPoint,
  SittingWarmUpPoint,
  TimerAttemptPoint,
  TimerCompetitionPoint,
} from "@/lib/stats/timer-analytics";
import type { ScrambleAdjustedSeriesPoint } from "@/lib/stats/scramble-complexity";
import { formatPercent } from "@/lib/stats/format";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import { formatHour } from "./solves-shared";

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };
const GRID_STROKE = "var(--border)";
const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
  fontSize: 12,
};
const TOOLTIP_ITEM_STYLE = {
  color: "var(--popover-foreground)",
  fontSize: 12,
};
const TOOLTIP_LABEL_STYLE = {
  color: "var(--popover-foreground)",
  fontWeight: 600,
  fontSize: 12,
};
const LEGEND_STYLE = { fontSize: 12, color: "var(--muted-foreground)" };

export const TIMER_PROGRESSION_AVERAGES = [
  "mo3",
  "ao5",
  "ao12",
  "ao50",
  "ao100",
] as const;
export type TimerProgressionAverage =
  (typeof TIMER_PROGRESSION_AVERAGES)[number];

const AVERAGE_STROKES: Record<TimerProgressionAverage, string> = {
  mo3: "var(--chart-2)",
  ao5: "var(--chart-3)",
  ao12: "var(--chart-5)",
  ao50: "var(--chart-4)",
  ao100: "var(--chart-1)",
};

function ChartFrame({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="h-60 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function durationFormatter(value: unknown): string {
  return formatDuration(Number(value));
}

function percentAxisFormatter(value: unknown): string {
  return `${Math.round(Number(value) * 100)}%`;
}

function percentFormatter(value: unknown): string {
  return formatPercent(Number(value), 1);
}

export function TimerProgressionChart({
  points,
  visibleAverages,
  comparePoints,
  compareLabel = "Baseline",
}: {
  points: TimerAttemptPoint[];
  visibleAverages: ReadonlySet<TimerProgressionAverage>;
  comparePoints?: TimerAttemptPoint[];
  compareLabel?: string;
}) {
  const hasCompare = Boolean(comparePoints && comparePoints.length > 0);
  const data = points.map((point, index) => ({
    ...point,
    bandBase: point.rollingP25Ms,
    bandSize:
      point.rollingP25Ms !== null && point.rollingP75Ms !== null
        ? Math.max(0, point.rollingP75Ms - point.rollingP25Ms)
        : null,
    baselineRollingMedianMs:
      comparePoints?.[index]?.rollingMedianMs ?? null,
  }));
  const singlePbPoints = points.filter(
    (point) => point.isSinglePb && point.timeMs !== null,
  );
  const ao5PbPoints = visibleAverages.has("ao5")
    ? points.filter((point) => point.isAo5Pb && point.ao5Ms !== null)
    : [];
  const ao12PbPoints = visibleAverages.has("ao12")
    ? points.filter((point) => point.isAo12Pb && point.ao12Ms !== null)
    : [];

  return (
    <ChartFrame label="Solve progression with rolling median, interquartile band, rolling averages, and PB markers">
      <ComposedChart
        data={data}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={durationFormatter}
          labelFormatter={(label) => `Solve ${label}`}
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Area
          type="monotone"
          dataKey="bandBase"
          stackId="band"
          stroke="none"
          fill="transparent"
          name="P25"
          legendType="none"
          tooltipType="none"
          isAnimationActive={false}
          connectNulls={false}
        />
        <Area
          type="monotone"
          dataKey="bandSize"
          stackId="band"
          stroke="none"
          fill="var(--chart-5)"
          fillOpacity={0.18}
          name="P25-P75 band"
          legendType="none"
          tooltipType="none"
          isAnimationActive={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="timeMs"
          name="Raw times"
          stroke="var(--chart-1)"
          strokeWidth={1}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="rollingMedianMs"
          name="Rolling median"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
        {hasCompare && (
          <Line
            type="monotone"
            dataKey="baselineRollingMedianMs"
            name={`${compareLabel} median`}
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
        {TIMER_PROGRESSION_AVERAGES.filter((key) =>
          visibleAverages.has(key),
        ).map((key) => (
          <Line
            key={key}
            type="monotone"
            dataKey={`${key}Ms`}
            name={key}
            stroke={AVERAGE_STROKES[key]}
            strokeWidth={1.5}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        ))}
        {singlePbPoints.map((point) => (
          <ReferenceDot
            key={`single-pb-${point.index}`}
            x={point.index}
            y={point.timeMs as number}
            r={4}
            fill="var(--chart-4)"
            stroke="var(--background)"
            strokeWidth={1.5}
            ifOverflow="extendDomain"
          />
        ))}
        {ao5PbPoints.map((point) => (
          <ReferenceDot
            key={`ao5-pb-${point.index}`}
            x={point.index}
            y={point.ao5Ms as number}
            r={3}
            fill="var(--chart-3)"
            stroke="var(--background)"
            strokeWidth={1}
            ifOverflow="extendDomain"
          />
        ))}
        {ao12PbPoints.map((point) => (
          <ReferenceDot
            key={`ao12-pb-${point.index}`}
            x={point.index}
            y={point.ao12Ms as number}
            r={3}
            fill="var(--chart-5)"
            stroke="var(--background)"
            strokeWidth={1}
            ifOverflow="extendDomain"
          />
        ))}
      </ComposedChart>
    </ChartFrame>
  );
}

export interface TimerPercentileStripItem {
  key: string;
  label: string;
  valueMs: number | null;
  required: number;
}

export function TimerPercentileStrip({
  items,
}: {
  items: TimerPercentileStripItem[];
}) {
  return (
    <div
      role="img"
      aria-label="Timer percentile strip from p10 through p99"
      className="flex min-h-60 flex-col justify-center gap-3 rounded-lg border border-dashed p-3"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {items.map((item) => (
          <div
            key={item.key}
            className="rounded-md border bg-background/60 px-2 py-2"
          >
            <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {item.label}
            </div>
            {item.valueMs !== null ? (
              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                {formatDuration(item.valueMs)}
              </div>
            ) : (
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Needs n ≥ {item.required}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-gradient-to-r from-[var(--chart-2)] via-[var(--chart-3)] to-[var(--chart-4)]" />
      <p className="text-[11px] text-muted-foreground">
        p10–p95 require at least 20 valid solves; p99 requires at least 100
        valid solves. DNFs are excluded from time percentiles.
      </p>
    </div>
  );
}

export interface TimerDnfTrendPoint {
  index: number;
  timestamp: number;
  dnfRate: number;
}

export function ScrambleComplexityProgressionChart({
  points,
}: {
  points: ScrambleAdjustedSeriesPoint[];
}) {
  const data = points.map((point, index) => ({
    index: index + 1,
    timePerTargetMs: point.timePerTargetMs,
    bucket: point.bucket,
    totalTargets: point.totalTargets,
  }));

  return (
    <ChartFrame label="Time per target progression by scramble complexity">
      <LineChart
        data={data}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={durationFormatter}
          labelFormatter={(label) => `Solve ${label}`}
        />
        <Line
          type="monotone"
          dataKey="timePerTargetMs"
          name="Time per target"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={{ r: 2 }}
          connectNulls={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  );
}

export function TimerCompetitionRollingChart({
  points,
}: {
  points: TimerCompetitionPoint[];
}) {
  return (
    <ChartFrame label="Rolling bo3 and mo3 competition series">
      <LineChart
        data={points}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={durationFormatter}
          labelFormatter={(label) => `Solve ${label}`}
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Line
          type="monotone"
          dataKey="bo3Ms"
          name="Rolling bo3"
          stroke="var(--chart-4)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="mo3Ms"
          name="Rolling mo3"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  );
}

export function TimerCleanRoundTrendChart({
  points,
}: {
  points: TimerCompetitionPoint[];
}) {
  return (
    <ChartFrame label="Clean-round probability trend over a rolling window">
      <LineChart
        data={points}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={percentFormatter}
          labelFormatter={(label) => `Solve ${label}`}
        />
        <Line
          type="monotone"
          dataKey="cleanRoundProbability"
          name="Clean-round probability"
          stroke="var(--chart-3)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  );
}

export function TimerDnfRateTrendChart({
  points,
  comparePoints,
  compareLabel = "Baseline",
}: {
  points: TimerDnfTrendPoint[];
  comparePoints?: TimerDnfTrendPoint[];
  compareLabel?: string;
}) {
  const hasCompare = Boolean(comparePoints && comparePoints.length > 0);
  const data = hasCompare
    ? points.map((point, index) => ({
        ...point,
        baselineDnfRate: comparePoints?.[index]?.dnfRate ?? null,
      }))
    : points;

  return (
    <ChartFrame label="Rolling DNF rate over solve attempts">
      <LineChart
        data={data}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={percentFormatter}
          labelFormatter={(label) => `Solve ${label}`}
        />
        {hasCompare && <Legend wrapperStyle={LEGEND_STYLE} />}
        <Line
          type="monotone"
          dataKey="dnfRate"
          name="Rolling DNF rate"
          stroke="var(--chart-4)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
        {hasCompare && (
          <Line
            type="monotone"
            dataKey="baselineDnfRate"
            name={`${compareLabel} DNF rate`}
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </LineChart>
    </ChartFrame>
  );
}

export function TimerWarmUpChart({
  points,
}: {
  points: SittingWarmUpPoint[];
}) {
  return (
    <ChartFrame label="Warm-up curve showing median time by solve position within a sitting">
      <LineChart
        data={points}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="solveIndex" tick={AXIS_TICK} minTickGap={12} />
        <YAxis
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={durationFormatter}
          labelFormatter={(label) => `Solve #${label} in sitting`}
        />
        <Line
          type="monotone"
          dataKey="medianMs"
          name="Median time"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={{ r: 2 }}
          connectNulls={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  );
}

export interface TimerMemoSharePoint {
  index: number;
  share: number;
  dnf: boolean;
}

export function TimerMemoShareChart({
  points,
  comparePoints,
  compareLabel = "Baseline",
}: {
  points: TimerMemoSharePoint[];
  comparePoints?: TimerMemoSharePoint[];
  compareLabel?: string;
}) {
  const hasCompare = Boolean(comparePoints && comparePoints.length > 0);
  const data = hasCompare
    ? points.map((point, index) => ({
        ...point,
        baselineShare: comparePoints?.[index]?.share ?? null,
      }))
    : points;

  return (
    <ChartFrame label="Memo share trend over multi-phase split solves">
      <LineChart
        data={data}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={percentFormatter}
          labelFormatter={(label) => `Split ${label}`}
        />
        {hasCompare && <Legend wrapperStyle={LEGEND_STYLE} />}
        <Line
          type="monotone"
          dataKey="share"
          name="Memo share"
          stroke="var(--chart-3)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
        {hasCompare && (
          <Line
            type="monotone"
            dataKey="baselineShare"
            name={`${compareLabel} share`}
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </LineChart>
    </ChartFrame>
  );
}

export function TimerSplitTimelineChart({
  points,
}: {
  points: Array<{ index: number; memoTimeMs: number; execTimeMs: number }>;
}) {
  return (
    <ChartFrame label="Memo and execution time over multi-phase solves">
      <ComposedChart
        data={points}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={durationFormatter}
          labelFormatter={(label) => `Split ${label}`}
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Line
          type="monotone"
          dataKey="memoTimeMs"
          name="Memo"
          stroke="var(--chart-3)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="execTimeMs"
          name="Execution"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}

export function TimerMemoExecScatterChart({
  points,
}: {
  points: MemoExecScatterPoint[];
}) {
  const validPoints = points.filter((point) => !point.dnf);
  const dnfPoints = points
    .filter((point) => point.dnf)
    .map((point) => ({ ...point, label: "DNF" }));

  return (
    <ChartFrame label="Memo time versus execution time scatter plot; DNF splits use diamond markers labelled DNF">
      <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} />
        <XAxis
          type="number"
          dataKey="memoTimeMs"
          name="Memo"
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <YAxis
          type="number"
          dataKey="execTimeMs"
          name="Execution"
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={54}
        />
        <ZAxis range={[45, 45]} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          cursor={{ strokeDasharray: "3 3" }}
          formatter={durationFormatter}
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Scatter
          name="Valid splits"
          data={validPoints}
          fill="var(--chart-2)"
          shape="circle"
          isAnimationActive={false}
        />
        <Scatter
          name="DNF splits (diamond)"
          data={dnfPoints}
          fill="var(--chart-4)"
          shape="diamond"
          isAnimationActive={false}
        >
          <LabelList
            dataKey="label"
            position="top"
            fill="var(--chart-4)"
            fontSize={9}
          />
        </Scatter>
      </ScatterChart>
    </ChartFrame>
  );
}

export interface TimerBucketDatum {
  key: number;
  label: string;
  count: number;
  validCount: number;
  medianMs: number | null;
  dnfRate: number;
}

function BucketBarChart({
  items,
  selectedKey,
  onSelect,
  ariaLabel,
  unitLabel,
}: {
  items: TimerBucketDatum[];
  selectedKey?: number;
  onSelect?: (key: number) => void;
  ariaLabel: string;
  unitLabel: string;
}) {
  const maxMedian = items.reduce(
    (maximum, item) =>
      item.medianMs !== null ? Math.max(maximum, item.medianMs) : maximum,
    0,
  );

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex min-h-60 w-full items-stretch gap-1 overflow-x-auto pb-1"
    >
      {items.map((item) => {
        const selected = selectedKey === item.key;
        const heightPercent =
          item.count === 0
            ? 2
            : item.medianMs !== null && maxMedian > 0
              ? Math.max(6, Math.round((item.medianMs / maxMedian) * 100))
              : 6;
        const detail = `${item.label} · ${item.count} solves · median ${
          item.medianMs === null ? "--" : formatDuration(item.medianMs)
        } · DNF ${formatPercent(item.dnfRate, 1)}`;
        return (
          <button
            key={item.key}
            type="button"
            aria-label={item.label}
            aria-pressed={selected}
            title={detail}
            disabled={!onSelect}
            onClick={() => onSelect?.(item.key)}
            className={cn(
              "group flex min-w-7 flex-1 flex-col items-center justify-end gap-1 rounded-md px-0.5 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-primary/10"
                : "hover:bg-muted/50 disabled:hover:bg-transparent",
            )}
          >
            <span className="flex h-36 w-full items-end justify-center">
              <span
                style={{ height: `${heightPercent}%` }}
                className={cn(
                  "w-full max-w-5 rounded-t-sm transition-colors",
                  item.count === 0
                    ? "bg-muted"
                    : selected
                      ? "bg-primary"
                      : "bg-[var(--chart-2)] group-hover:bg-[var(--chart-1)]",
                )}
              />
            </span>
            <span
              className={cn(
                "w-full truncate text-center text-[10px] tabular-nums",
                selected
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {item.label}
            </span>
            <span className="text-[9px] tabular-nums text-muted-foreground">
              {item.count > 0 ? `${item.count}` : ""}
            </span>
          </button>
        );
      })}
      <span className="sr-only">{unitLabel}</span>
    </div>
  );
}

export function TimerTimeOfDayBarChart({
  hours,
  selectedHour,
  onSelect,
}: {
  hours: Array<{
    hour: number;
    count: number;
    validCount: number;
    medianMs: number | null;
    dnfRate: number;
  }>;
  selectedHour?: number;
  onSelect?: (hour: number) => void;
}) {
  const items: TimerBucketDatum[] = hours.map((bucket) => ({
    key: bucket.hour,
    label: formatHour(bucket.hour),
    count: bucket.count,
    validCount: bucket.validCount,
    medianMs: bucket.medianMs,
    dnfRate: bucket.dnfRate,
  }));

  return (
    <BucketBarChart
      items={items}
      selectedKey={selectedHour}
      onSelect={onSelect}
      ariaLabel="Median solve time by hour of day; select a bar to filter by hour"
      unitLabel="Local hour of day"
    />
  );
}

export function TimerWeekdayBarChart({
  weekdays,
  selectedWeekday,
  onSelect,
}: {
  weekdays: Array<{
    weekday: number;
    count: number;
    validCount: number;
    medianMs: number | null;
    dnfRate: number;
  }>;
  selectedWeekday?: number;
  onSelect?: (weekday: number) => void;
}) {
  const labels = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  const items: TimerBucketDatum[] = weekdays.map((bucket) => ({
    key: bucket.weekday,
    label: labels[bucket.weekday] ?? String(bucket.weekday),
    count: bucket.count,
    validCount: bucket.validCount,
    medianMs: bucket.medianMs,
    dnfRate: bucket.dnfRate,
  }));

  return (
    <BucketBarChart
      items={items}
      selectedKey={selectedWeekday}
      onSelect={onSelect}
      ariaLabel="Median solve time by weekday; select a bar to filter by weekday"
      unitLabel="Local weekday"
    />
  );
}

export function TimerCountBarChart({
  points,
}: {
  points: Array<{ label: string; count: number }>;
}) {
  return (
    <ChartFrame label="Solve counts by bucket">
      <BarChart
        data={points}
        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={12} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
        />
        <Bar
          dataKey="count"
          name="Solves"
          fill="var(--chart-2)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}
