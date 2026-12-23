import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDuration } from "@/lib/timer/solve-stats";
import type {
  AlgorithmActivityPoint,
  AlgorithmMethodCount,
} from "@/lib/stats/algorithm-analytics";
import type {
  MemoActivityPoint,
  MemoDueDay,
  MemoStatusCount,
} from "@/lib/stats/memo-analytics";
import type {
  TimerActivityPoint,
  TimerAttemptPoint,
  TimerDistributionBin,
} from "@/lib/stats/timer-analytics";
import type { TrainingActivityPoint } from "@/lib/stats/overview";
import { formatPercent } from "@/lib/stats/format";
import { ProgressBar } from "./StatsUi";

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

export function TrainingActivityChart({
  points,
  comparePoints,
  compareLabel = "Baseline",
}: {
  points: TrainingActivityPoint[];
  comparePoints?: TrainingActivityPoint[];
  compareLabel?: string;
}) {
  const hasCompare = Boolean(comparePoints && comparePoints.length > 0);
  const chartData = hasCompare
    ? points.map((point, index) => ({
        ...point,
        baselineTotal: comparePoints?.[index]?.total ?? null,
      }))
    : points;

  return (
    <ChartFrame
      label={
        hasCompare
          ? `Training activity by period compared with ${compareLabel}`
          : "Training activity by period"
      }
    >
      <ComposedChart
        data={chartData}
        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={20} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Bar
          dataKey="timer"
          name="Timer"
          stackId="activity"
          fill="var(--chart-1)"
          radius={[2, 2, 0, 0]}
        />
        <Bar
          dataKey="algorithm"
          name="Algorithms"
          stackId="activity"
          fill="var(--chart-2)"
          radius={[2, 2, 0, 0]}
        />
        <Bar
          dataKey="memo"
          name="Memo"
          stackId="activity"
          fill="var(--chart-3)"
          radius={[3, 3, 0, 0]}
        />
        {hasCompare && (
          <Line
            type="monotone"
            dataKey="baselineTotal"
            name={compareLabel}
            stroke="var(--muted-foreground)"
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </ComposedChart>
    </ChartFrame>
  );
}

export function TimerAttemptChart({
  points,
}: {
  points: TimerAttemptPoint[];
}) {
  return (
    <ChartFrame label="Timer attempt times and rolling averages">
      <ComposedChart
        data={points}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis tick={AXIS_TICK} tickFormatter={durationFormatter} width={54} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={durationFormatter}
          labelFormatter={(label) => `Attempt ${label}`}
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Line
          type="monotone"
          dataKey="timeMs"
          name="Time"
          stroke="var(--chart-1)"
          strokeWidth={1.5}
          dot={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="rollingMeanMs"
          name="12-solve mean"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="ao12Ms"
          name="Rolling Ao12"
          stroke="var(--chart-3)"
          strokeWidth={1.5}
          dot={false}
          connectNulls={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}

export function TimerDistributionChart({
  bins,
}: {
  bins: TimerDistributionBin[];
}) {
  const data = bins.map((bin) => ({
    ...bin,
    label: formatDuration(bin.lowerMs),
    range: `${formatDuration(bin.lowerMs)} - ${formatDuration(bin.upperMs)}`,
  }));

  return (
    <ChartFrame label="Solve time distribution">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={12} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          labelFormatter={(_label, payload) =>
            payload?.[0]?.payload?.range ?? ""
          }
        />
        <Bar
          dataKey="count"
          name="Solves"
          fill="var(--chart-5)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}

export function TimerActivityChart({
  points,
}: {
  points: TimerActivityPoint[];
}) {
  return (
    <ChartFrame label="Timer solves by period">
      <BarChart data={points} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={20} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Bar
          dataKey="attempts"
          name="Attempts"
          fill="var(--chart-1)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}

export function TimerSplitChart({
  points,
}: {
  points: Array<{ index: number; memoTimeMs: number; execTimeMs: number }>;
}) {
  return (
    <ChartFrame label="Memo and execution split over time">
      <ComposedChart
        data={points}
        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="index" tick={AXIS_TICK} minTickGap={20} />
        <YAxis tick={AXIS_TICK} tickFormatter={durationFormatter} width={54} />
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
        />
        <Line
          type="monotone"
          dataKey="execTimeMs"
          name="Execution"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}

export function MemoActivityChart({
  points,
}: {
  points: MemoActivityPoint[];
}) {
  return (
    <ChartFrame label="Memo reviews and accuracy by period">
      <ComposedChart
        data={points}
        margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={20} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <YAxis
          yAxisId="accuracy"
          orientation="right"
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={(value) => `${Math.round(Number(value) * 100)}%`}
          width={40}
        />
        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Bar
          dataKey="correct"
          name="Correct"
          stackId="reviews"
          fill="var(--chart-2)"
          radius={[2, 2, 0, 0]}
        />
        <Bar
          dataKey="incorrect"
          name="Missed"
          stackId="reviews"
          fill="var(--chart-4)"
          radius={[3, 3, 0, 0]}
        />
        <Line
          yAxisId="accuracy"
          type="monotone"
          dataKey="accuracy"
          name="Accuracy"
          stroke="var(--chart-1)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}

export function MemoDueChart({ days }: { days: MemoDueDay[] }) {
  return (
    <ChartFrame label="Memo reviews due over the next two weeks">
      <BarChart data={days} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={16} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Bar
          dataKey="count"
          name="Due pairs"
          fill="var(--chart-3)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}

export function MemoStatusList({ rows }: { rows: MemoStatusCount[] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className="space-y-3">
      {rows.map((row, index) => (
        <div key={row.status} className="space-y-1">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="capitalize">{row.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {row.count}
              {total > 0 && ` · ${formatPercent(row.count / total)}`}
            </span>
          </div>
          <ProgressBar
            value={total > 0 ? row.count / total : null}
            className={
              index === 0
                ? "[&>div]:bg-muted-foreground/50"
                : index === 1
                  ? "[&>div]:bg-[var(--chart-3)]"
                  : index === 2
                    ? "[&>div]:bg-[var(--chart-5)]"
                    : "[&>div]:bg-[var(--chart-2)]"
            }
          />
        </div>
      ))}
    </div>
  );
}

export function AlgorithmActivityChart({
  points,
}: {
  points: AlgorithmActivityPoint[];
}) {
  const data = points.map((point) => ({
    ...point,
    clean: Math.max(0, point.attempts - point.hinted),
  }));

  return (
    <ChartFrame label="Algorithm attempts and hints by period">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={20} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Bar
          dataKey="clean"
          name="Clean"
          stackId="attempts"
          fill="var(--chart-2)"
          radius={[2, 2, 0, 0]}
        />
        <Bar
          dataKey="hinted"
          name="Hint used"
          stackId="attempts"
          fill="var(--chart-3)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}

export function AlgorithmMethodChart({
  rows,
}: {
  rows: AlgorithmMethodCount[];
}) {
  const data = rows.map((row) => ({
    ...row,
    shortLabel: row.label,
  }));

  return (
    <ChartFrame label="Algorithm attempts by method">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 8, right: 12, left: 12, bottom: 0 }}
      >
        <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} />
        <YAxis
          type="category"
          dataKey="shortLabel"
          tick={AXIS_TICK}
          width={90}
        />
        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Bar
          dataKey="attempts"
          name="Attempts"
          fill="var(--chart-1)"
          radius={[0, 3, 3, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}
